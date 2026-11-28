import type { PrismaClient } from "./generated/prisma/client";
import { ArticleStatus, NotificationType } from "./generated/prisma/enums";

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
 * stays published as an alternative, and its author keeps their badge.
 * Safe to call again with the same input.
 */
export async function featureArticle(
  db: PrismaClient,
  { topicId, articleId, actorId, notify = true }: FeatureArticleInput,
): Promise<FeatureArticleResult> {
  return db.$transaction(async (tx) => {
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

    const badge = await tx.badge.findUnique({
      where: { slug: FEATURED_AUTHOR_BADGE },
      select: { id: true },
    });
    if (!badge)
      throw new FeatureArticleError(`Badge "${FEATURED_AUTHOR_BADGE}" is missing. Run the seed.`);

    const previousArticleId = topic.featuredArticleId;
    const changed = previousArticleId !== articleId;
    if (changed) {
      await tx.topic.update({
        where: { id: topicId },
        data: { featuredArticleId: articleId, needsBetterArticle: false },
      });
    }

    const awardKey = { userId: article.authorId, badgeId: badge.id, articleId };
    const existingAward = await tx.userBadge.findUnique({
      where: { userId_badgeId_articleId: awardKey },
      select: { id: true },
    });
    if (!existingAward) {
      await tx.userBadge.create({ data: { ...awardKey, awardedById: actorId ?? null } });
    }
    const badgeAwarded = !existingAward;

    if (notify && changed) {
      const payload = { articleId, topicId, articleTitle: article.title, topicTitle: topic.title };
      await tx.notification.create({
        data: { userId: article.authorId, type: NotificationType.ARTICLE_FEATURED, payload },
      });
      if (badgeAwarded) {
        await tx.notification.create({
          data: {
            userId: article.authorId,
            type: NotificationType.BADGE_EARNED,
            payload: { badgeSlug: FEATURED_AUTHOR_BADGE, articleId },
          },
        });
      }
      if (previousArticleId) {
        const previous = await tx.article.findUnique({
          where: { id: previousArticleId },
          select: { authorId: true, title: true },
        });
        if (previous && previous.authorId !== article.authorId) {
          await tx.notification.create({
            data: {
              userId: previous.authorId,
              type: NotificationType.ARTICLE_REPLACED_AS_FEATURED,
              payload: {
                articleId: previousArticleId,
                topicId,
                articleTitle: previous.title,
                topicTitle: topic.title,
              },
            },
          });
        }
      }
    }

    return { changed, previousArticleId, badgeAwarded };
  });
}
