// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isFollowing, setFollow } from "./follows";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("follows", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);
  let n = 0;

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  const user = (extra: { username?: null; bannedAt?: Date } = {}) =>
    db.user.create({
      data: { email: `fo${run}-${++n}@example.com`, username: `fo${run}-${n}`, ...extra },
    });

  it("follows and unfollows people idempotently", async () => {
    const [me, them] = [await user(), await user()];
    const target = { kind: "user", id: them.id } as const;
    expect(await setFollow(db, me.id, target, true)).toBe(true);
    expect(await setFollow(db, me.id, target, true)).toBe(true);
    expect(await isFollowing(db, me.id, target)).toBe(true);
    expect(await db.follow.count({ where: { followingId: them.id } })).toBe(1);
    expect(await setFollow(db, me.id, target, false)).toBe(true);
    expect(await setFollow(db, me.id, target, false)).toBe(true);
    expect(await isFollowing(db, me.id, target)).toBe(false);
  });

  it("notifies the person followed once, even after unfollowing and refollowing", async () => {
    const [me, them] = [await user(), await user()];
    const target = { kind: "user", id: them.id } as const;
    await setFollow(db, me.id, target, true);
    await setFollow(db, me.id, target, true);
    await setFollow(db, me.id, target, false);
    await setFollow(db, me.id, target, true);
    const rows = await db.notification.findMany({ where: { userId: them.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "NEW_FOLLOWER", payload: { actorId: me.id } });
  });

  it("refuses yourself, banned users, users without a username and unknown tags", async () => {
    const me = await user();
    for (const id of [
      me.id,
      (await user({ bannedAt: new Date() })).id,
      (await user({ username: null })).id,
      "nope",
    ]) {
      expect(await setFollow(db, me.id, { kind: "user", id }, true)).toBe(false);
    }
    expect(await setFollow(db, me.id, { kind: "tag", slug: `missing-${run}` }, true)).toBe(false);
    expect(await db.follow.count({ where: { followerId: me.id } })).toBe(0);
  });

  it("follows and unfollows tags by slug", async () => {
    const me = await user();
    const tag = await db.tag.create({ data: { slug: `fo-${run}`, name: "Tag" } });
    const target = { kind: "tag", slug: tag.slug } as const;
    expect(await setFollow(db, me.id, target, true)).toBe(true);
    expect(await isFollowing(db, me.id, target)).toBe(true);
    await setFollow(db, me.id, target, false);
    expect(await isFollowing(db, me.id, target)).toBe(false);
  });
});
