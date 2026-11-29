import type { NotificationPayloads, NotificationType, PrismaClient } from "@needcode/db";
import { displayName } from "@/lib/articles/public";
import { routes } from "@/lib/routes";

// The reader's in-app notifications (PRD §5.7, issue #28). Rows are written by
// `createNotification()` from @needcode/db, in this app and the admin app.

export const NOTIFICATIONS_LIMIT = 50;

export type NotificationView = {
  id: string;
  /** Plain text: titles and names are rendered by React, never as HTML. */
  text: string;
  /** Where the notification leads, or null when that page is gone. */
  href: string | null;
  createdAt: string;
  read: boolean;
};

export type NotificationsDb = Pick<PrismaClient, "notification" | "article" | "user" | "badge">;

export function unreadNotificationCount(db: NotificationsDb, userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

/** Marks one of the user's notifications read, or all of them when `id` is omitted. */
export async function markNotificationsRead(
  db: NotificationsDb,
  userId: string,
  id?: string,
): Promise<void> {
  // userId in the filter: nobody can touch another user's notifications.
  await db.notification.updateMany({
    where: { userId, readAt: null, ...(id ? { id } : {}) },
    data: { readAt: new Date() },
  });
}

type Payload = Partial<NotificationPayloads[NotificationType]> & Record<string, unknown>;

const quoted = (title: unknown) => `“${typeof title === "string" && title ? title : "Untitled"}”`;

/** The user's latest notifications, newest first, with their text and links. */
export async function listNotifications(
  db: NotificationsDb,
  user: { id: string; username: string },
): Promise<NotificationView[]> {
  const rows = await db.notification.findMany({
    where: { userId: user.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: NOTIFICATIONS_LIMIT,
  });
  const payloads = rows.map((row) => (row.payload ?? {}) as Payload);
  const ids = (key: "articleId" | "actorId" | "badgeSlug") => [
    ...new Set(payloads.map((p) => p[key]).filter((v): v is string => typeof v === "string")),
  ];

  // Links and names are looked up now, so they follow renames and never point at hidden pages.
  const [articles, actors, badges] = await Promise.all([
    db.article.findMany({
      where: { id: { in: ids("articleId") }, status: "PUBLISHED" },
      select: { id: true, slug: true, author: { select: { username: true, deletedAt: true } } },
    }),
    db.user.findMany({
      where: { id: { in: ids("actorId") } },
      select: { id: true, name: true, username: true, deletedAt: true },
    }),
    db.badge.findMany({
      where: { slug: { in: ids("badgeSlug") } },
      select: { slug: true, name: true },
    }),
  ]);
  const liveArticle = new Map(
    articles.flatMap((a) =>
      a.author.username && !a.author.deletedAt
        ? [[a.id, routes.article(a.author.username, a.slug)] as const]
        : [],
    ),
  );
  const actorById = new Map(actors.map((a) => [a.id, a]));
  const badgeName = new Map(badges.map((b) => [b.slug, b.name]));

  return rows.map((row, i) => {
    const p = payloads[i]!;
    const live = typeof p.articleId === "string" ? (liveArticle.get(p.articleId) ?? null) : null;
    const actor = typeof p.actorId === "string" ? actorById.get(p.actorId) : undefined;
    const who = actor ? displayName(actor) : "Someone";
    const actorProfile =
      actor?.username && !actor.deletedAt ? routes.profile(actor.username) : null;
    const edit = typeof p.articleId === "string" ? routes.editArticle(p.articleId) : null;
    const comments = live ? `${live}#comments` : null;

    const [text, href] = ((): [string, string | null] => {
      switch (row.type) {
        case "ARTICLE_APPROVED":
          return [
            p.revisionId
              ? `Your edit to ${quoted(p.articleTitle)} was approved and is live.`
              : `${quoted(p.articleTitle)} was approved and published.`,
            live,
          ];
        case "ARTICLE_FEATURED":
          return [
            `${quoted(p.articleTitle)} is now the featured article for ${p.topicTitle}.`,
            live,
          ];
        case "ARTICLE_REPLACED_AS_FEATURED":
          return [
            `${quoted(p.articleTitle)} is no longer featured for ${p.topicTitle}. It stays published as another approach.`,
            live,
          ];
        case "ARTICLE_CHANGES_REQUESTED":
          return [`A reviewer asked for changes to ${quoted(p.articleTitle)}.`, edit];
        case "ARTICLE_REJECTED":
          return [`${quoted(p.articleTitle)} was not accepted. See the reviewer's note.`, edit];
        case "BADGE_EARNED": {
          const name = (typeof p.badgeSlug === "string" && badgeName.get(p.badgeSlug)) || "a new";
          return [`You earned the ${name} badge.`, routes.profile(user.username)];
        }
        case "COMMENT_REPLY":
          return [`${who} replied to your comment on ${quoted(p.articleTitle)}.`, comments];
        case "ARTICLE_COMMENT":
          return [`${who} commented on ${quoted(p.articleTitle)}.`, comments];
        case "NEW_FOLLOWER":
          return [`${who} started following you.`, actorProfile];
        case "FOLLOWED_AUTHOR_POSTED":
          return [`${who} published ${quoted(p.articleTitle)}.`, live];
        case "REVIEW_ASSIGNED":
          // Reviewers work in the admin app; the public site has nothing to link to.
          return [`You were asked to review ${quoted(p.articleTitle)}.`, null];
      }
    })();

    return {
      id: row.id,
      text,
      href,
      createdAt: row.createdAt.toISOString(),
      read: row.readAt !== null,
    };
  });
}
