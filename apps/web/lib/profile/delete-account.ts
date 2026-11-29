import type { PrismaClient } from "@needcode/db";

/** Article states the author was still working on: withdrawn on deletion, never published. */
// SCHEDULED too, so the admin app's scheduled job never publishes a deleted account's article.
const UNPUBLISHED = ["DRAFT", "SUBMITTED", "IN_REVIEW", "CHANGES_REQUESTED", "SCHEDULED"] as const;
/** Edits to live articles that haven't been approved yet. */
const OPEN_REVISIONS = ["DRAFT", "PENDING", "CHANGES_REQUESTED"] as const;

/**
 * Deletes an account, in one transaction. The row is anonymised, not removed, so published
 * articles and comments stay up as "Deleted user" and the username stays reserved.
 *
 * - Cleared: email, Google ID, name, avatar, bio, location, links, role and theme.
 * - Removed: every session (web and admin), follows both ways, tag follows, bookmarks,
 *   notifications and track progress.
 * - Withdrawn: unpublished articles are archived, and pending edits to live ones are dropped.
 * - Kept, attached to the anonymous row: published articles, comments, reactions, likes,
 *   reports and uploaded images (articles still show them).
 *
 * See docs/profile.md.
 */
export async function deleteAccount(db: PrismaClient, userId: string, now = new Date()) {
  await db.$transaction([
    db.session.deleteMany({ where: { userId } }),
    db.follow.deleteMany({ where: { OR: [{ followerId: userId }, { followingId: userId }] } }),
    db.tagFollow.deleteMany({ where: { userId } }),
    db.bookmark.deleteMany({ where: { userId } }),
    db.notification.deleteMany({ where: { userId } }),
    db.trackProgress.deleteMany({ where: { userId } }),
    db.article.updateMany({
      where: { authorId: userId, status: { in: [...UNPUBLISHED] } },
      data: { status: "ARCHIVED", archivedAt: now },
    }),
    db.articleRevision.deleteMany({
      where: { article: { authorId: userId }, status: { in: [...OPEN_REVISIONS] } },
    }),
    db.user.update({
      where: { id: userId },
      data: {
        email: null,
        googleSub: null,
        name: null,
        avatarUrl: null,
        bio: null,
        location: null,
        websiteUrl: null,
        githubUrl: null,
        linkedinUrl: null,
        role: "USER",
        themePreference: "SYSTEM",
        deletedAt: now,
      },
    }),
  ]);
}
