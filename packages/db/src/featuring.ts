import type { Prisma, PrismaClient } from "./generated/prisma/client";
import { ArticleStatus } from "./generated/prisma/enums";
import { createNotification } from "./notifications";

/** Slug of the badge awarded when an article becomes a topic's featured article. */
export const FEATURED_AUTHOR_BADGE = "featured-author";

export class FeatureArticleError extends Error {
  override name = "FeatureArticleError";
}

export interface FeatureArticleInput {
  topicId: string;
  articleId: string;
  /** The admin making the change. Recorded on the badge award. */
  actorId?: string;
  /** Send in-app notifications to the new and previous authors. Defaults to true. */
  notify?: boolean;
  /** Award the Featured Author badge. Defaults to true; admins can feature without it. */
  awardBadge?: boolean;
}

export interface FeatureArticleResult {
  /** False when the article was already the topic's featured article. */
  changed: boolean;
  previousArticleId: string | null;
  /** True when this call created the author's Featured Author award for the article. */
  badgeAwarded: boolean;
}

/**
 * Makes a published article its topic's featured article and awards its author
 * the Featured Author badge, all in one transaction. The previous featured article
 * stays published and moves to the top of the alternatives (`rankInTopic` 0); its
 * author keeps their badge. Safe to call again with the same input.
 *
 * Pass a transaction client to run inside the caller's transaction (the admin app
 * publishes and features in one), or a `PrismaClient` to get a transaction of its own.
 */
export async function featureArticle(
  db: PrismaClient | Prisma.TransactionClient,
  { topicId, articleId, actorId, notify = true, awardBadge = true }: FeatureArticleInput,
): Promise<FeatureArticleResult> {
  const run = async (tx: Prisma.TransactionClient): Promise<FeatureArticleResult> => {
    const article = await tx.article.findUnique({
      where: { id: articleId },
      select: { id: true, topicId: true, status: true, authorId: true, title: true },
    });
    if (!article) throw new FeatureArticleError("Article not found.");
    if (article.topicId !== topicId) {
      throw new FeatureArticleError("Article does not belong to this topic.");
    }
    if (article.status !== ArticleStatus.PUBLISHED) {
      throw new FeatureArticleError("Only published articles can be featured.");
    }

    const topic = await tx.topic.findUnique({
      where: { id: topicId },
      select: { featuredArticleId: true, title: true },
    });
    if (!topic) throw new FeatureArticleError("Topic not found.");

    const previousArticleId = topic.featuredArticleId;
    const changed = previousArticleId !== articleId;
    if (changed) {
      await tx.topic.update({
        where: { id: topicId },
        data: { featuredArticleId: articleId, needsBetterArticle: false },
      });
      if (previousArticleId) {
        // Make room at the top of "Other approaches" for the article that was featured.
        await tx.article.updateMany({
          where: {
            topicId,
            status: ArticleStatus.PUBLISHED,
            id: { notIn: [articleId, previousArticleId] },
            rankInTopic: { not: null },
          },
          data: { rankInTopic: { increment: 1 } },
        });
        await tx.article.updateMany({
          where: { id: previousArticleId },
          data: { rankInTopic: 0 },
        });
      }
    }

    let badgeAwarded = false;
    if (awardBadge) {
      const badge = await tx.badge.findUnique({
        where: { slug: FEATURED_AUTHOR_BADGE },
        select: { id: true },
      });
      if (!badge)
        throw new FeatureArticleError(`Badge "${FEATURED_AUTHOR_BADGE}" is missing. Run the seed.`);
      const awardKey = { userId: article.authorId, badgeId: badge.id, articleId };
      const existingAward = await tx.userBadge.findUnique({
        where: { userId_badgeId_articleId: awardKey },
        select: { id: true },
      });
      if (!existingAward) {
        await tx.userBadge.create({ data: { ...awardKey, awardedById: actorId ?? null } });
        badgeAwarded = true;
      }
    }

    if (notify && changed) {
      const ref = { articleId, topicId, articleTitle: article.title, topicTitle: topic.title };
      await createNotification(tx, {
        userId: article.authorId,
        type: "ARTICLE_FEATURED",
        payload: ref,
      });
      if (badgeAwarded) {
        await createNotification(tx, {
          userId: article.authorId,
          type: "BADGE_EARNED",
          payload: { badgeSlug: FEATURED_AUTHOR_BADGE, articleId },
        });
      }
      if (previousArticleId) {
        const previous = await tx.article.findUnique({
          where: { id: previousArticleId },
          select: { authorId: true, title: true },
        });
        if (previous && previous.authorId !== article.authorId) {
          await createNotification(tx, {
            userId: previous.authorId,
            type: "ARTICLE_REPLACED_AS_FEATURED",
            payload: { ...ref, articleId: previousArticleId, articleTitle: previous.title },
          });
        }
      }
    }

    return { changed, previousArticleId, badgeAwarded };
  };
  return "$transaction" in db ? db.$transaction(run) : run(db);
}
