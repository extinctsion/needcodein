import type { PrismaClient } from "@needcode/db";

// Following people and tags (PRD §5.7). The "Following" feed sort reads these; see docs/feed.md.

export type FollowTarget = { kind: "user"; id: string } | { kind: "tag"; slug: string };
export type FollowsDb = Pick<PrismaClient, "user" | "tag" | "follow" | "tagFollow">;

/** The id of what can be followed, or null: unknown, deleted, banned, no username, or yourself. */
async function resolve(db: FollowsDb, userId: string, target: FollowTarget) {
  if (target.kind === "tag") {
    return (await db.tag.findUnique({ where: { slug: target.slug }, select: { id: true } }))?.id;
  }
  if (target.id === userId) return null;
  const user = await db.user.findFirst({
    where: { id: target.id, username: { not: null }, deletedAt: null, bannedAt: null },
    select: { id: true },
  });
  return user?.id ?? null;
}

export async function isFollowing(
  db: FollowsDb,
  userId: string,
  target: FollowTarget,
): Promise<boolean> {
  if (target.kind === "user") {
    return !!(await db.follow.findUnique({
      where: { followerId_followingId: { followerId: userId, followingId: target.id } },
    }));
  }
  return !!(await db.tagFollow.findFirst({ where: { userId, tag: { slug: target.slug } } }));
}

/**
 * Sets (not toggles) a follow, so repeated or retried submits are idempotent.
 * Returns false when the target can't be followed.
 */
export async function setFollow(
  db: FollowsDb,
  userId: string,
  target: FollowTarget,
  on: boolean,
): Promise<boolean> {
  const id = await resolve(db, userId, target);
  if (!id) return false;
  // createMany + skipDuplicates is INSERT ... ON CONFLICT DO NOTHING: safe when two tabs race.
  if (target.kind === "user") {
    if (on) {
      await db.follow.createMany({
        data: [{ followerId: userId, followingId: id }],
        skipDuplicates: true,
      });
    } else await db.follow.deleteMany({ where: { followerId: userId, followingId: id } });
  } else if (on) {
    await db.tagFollow.createMany({ data: [{ userId, tagId: id }], skipDuplicates: true });
  } else await db.tagFollow.deleteMany({ where: { userId, tagId: id } });
  return true;
}
