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
