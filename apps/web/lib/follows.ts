import type { PrismaClient } from "@needcode/db";

// Following users and tags (#27). Joins are unique pairs in the database, so a double click or two
// tabs can't create duplicates. See docs/follows.md.

export type FollowKind = "user" | "tag";
export type FollowsDb = Pick<PrismaClient, "user" | "tag" | "follow" | "tagFollow">;

export function isFollowKind(value: unknown): value is FollowKind {
  return value === "user" || value === "tag";
}

/** The user or tag being followed, or null when it doesn't exist (or is a banned/deleted user). */
async function findTarget(db: FollowsDb, kind: FollowKind, target: string) {
  const key = target.toLowerCase();
  if (kind === "tag") {
    return db.tag.findUnique({ where: { slug: key }, select: { id: true } });
  }
  return db.user.findFirst({
    where: { username: key, deletedAt: null, bannedAt: null },
    select: { id: true },
  });
}

/** Whether `userId` follows the target. False for unknown targets. */
export async function isFollowing(
  db: FollowsDb,
  userId: string,
  kind: FollowKind,
  target: string,
): Promise<boolean> {
  const found = await findTarget(db, kind, target);
  if (!found) return false;
  const count =
    kind === "tag"
      ? await db.tagFollow.count({ where: { userId, tagId: found.id } })
      : await db.follow.count({ where: { followerId: userId, followingId: found.id } });
  return count > 0;
}

export type SetFollowResult =
  { ok: true; following: boolean; targetId: string } | { ok: false; problem: "not_found" | "self" };

/** Follows or unfollows. Idempotent: following twice, or unfollowing nothing, is fine. */
export async function setFollow(
  db: FollowsDb,
  userId: string,
  kind: FollowKind,
  target: string,
  on: boolean,
): Promise<SetFollowResult> {
  const found = await findTarget(db, kind, target);
  if (!found) return { ok: false, problem: "not_found" };
  if (kind === "user") {
    if (found.id === userId) return { ok: false, problem: "self" };
    const pair = { followerId: userId, followingId: found.id };
    if (on) await db.follow.createMany({ data: [pair], skipDuplicates: true });
    else await db.follow.deleteMany({ where: pair });
  } else {
    const pair = { userId, tagId: found.id };
    if (on) await db.tagFollow.createMany({ data: [pair], skipDuplicates: true });
    else await db.tagFollow.deleteMany({ where: pair });
  }
  return { ok: true, following: on, targetId: found.id };
}
