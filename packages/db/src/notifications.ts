import type { Prisma, PrismaClient } from "./generated/prisma/client";
import type { NotificationType } from "./generated/prisma/enums";

// In-app notifications (PRD §5.7). Both apps create them only through these helpers, so every
// payload has one known shape. Payloads go to one recipient: put in only what they may see.

type ArticleRef = { articleId: string; articleTitle: string };
type TopicRef = { topicId: string; topicTitle: string };

/** The payload stored for each notification type. */
export type NotificationPayloads = {
  ARTICLE_APPROVED: ArticleRef & { revisionId: string | null };
  ARTICLE_FEATURED: ArticleRef & TopicRef;
  ARTICLE_REPLACED_AS_FEATURED: ArticleRef & TopicRef;
  ARTICLE_CHANGES_REQUESTED: ArticleRef & { revisionId: string | null };
  ARTICLE_REJECTED: ArticleRef & { revisionId: string | null };
  BADGE_EARNED: { badgeSlug: string; articleId: string | null };
  /** Someone replied to the recipient's comment. */
  COMMENT_REPLY: ArticleRef & { commentId: string; actorId: string };
  /** Someone commented on the recipient's article. */
  ARTICLE_COMMENT: ArticleRef & { commentId: string; actorId: string };
  NEW_FOLLOWER: { actorId: string };
  FOLLOWED_AUTHOR_POSTED: ArticleRef & { actorId: string };
  REVIEW_ASSIGNED: ArticleRef & { revisionId: string | null; assignedById: string };
};

export type NotificationInput = {
  [T in NotificationType]: {
    userId: string;
    type: T;
    payload: NotificationPayloads[T];
    /** Who caused it. No notification is created when it is the recipient. */
    actorId?: string | null;
  };
}[NotificationType];

type NotificationDb = Pick<PrismaClient, "notification"> | Prisma.TransactionClient;

/**
 * Creates one notification, unless the recipient caused it themselves.
 * Pass a transaction client to create it with the change it reports.
 */
export async function createNotification(
  db: NotificationDb,
  input: NotificationInput,
): Promise<boolean> {
  if (input.actorId && input.actorId === input.userId) return false;
  await db.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      payload: input.payload as Prisma.InputJsonObject,
    },
  });
  return true;
}

type FollowersDb = Pick<PrismaClient, "follow" | "notification"> | Prisma.TransactionClient;

/**
 * Tells everyone who follows the author that a new article is live, in one batched insert.
 * Call it once, when an article is first published (not for approved edits).
 * Returns how many notifications were created.
 */
export async function notifyFollowersOfNewArticle(
  db: FollowersDb,
  article: { articleId: string; articleTitle: string; authorId: string },
): Promise<number> {
  const followers = await db.follow.findMany({
    where: { followingId: article.authorId, follower: { deletedAt: null, bannedAt: null } },
    select: { followerId: true },
  });
  if (followers.length === 0) return 0;
  const payload: NotificationPayloads["FOLLOWED_AUTHOR_POSTED"] = {
    articleId: article.articleId,
    articleTitle: article.articleTitle,
    actorId: article.authorId,
  };
  const { count } = await db.notification.createMany({
    data: followers.map((f) => ({
      userId: f.followerId,
      type: "FOLLOWED_AUTHOR_POSTED" as const,
      payload,
    })),
  });
  return count;
}
