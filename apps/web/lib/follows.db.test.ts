// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadFeed } from "./feed/public";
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

  const user = (extra: { bannedAt?: Date } = {}) => {
    const username = `fo${run}-${++n}`;
    return db.user.create({ data: { email: `${username}@example.com`, username, ...extra } });
  };
  const tag = () => db.tag.create({ data: { slug: `fo-${run}-${++n}`, name: `Tag ${n}` } });
  const article = (authorId: string, tagId?: string) =>
    db.article.create({
      data: {
        authorId,
        slug: `a-${run}-${++n}`,
        title: `Article ${n}`,
        bodyMarkdown: "Body.",
        status: "PUBLISHED",
        publishedAt: new Date(Date.now() - n * 1000),
        ...(tagId ? { tags: { create: [{ tagId }] } } : {}),
      },
    });

  it("follows and unfollows users and tags, idempotently", async () => {
    const [reader, author, t] = [await user(), await user(), await tag()];
    expect(await setFollow(db, reader.id, "user", author.username!.toUpperCase(), true)).toEqual({
      ok: true,
      following: true,
      targetId: author.id,
    });
    await setFollow(db, reader.id, "user", author.username!, true);
    expect(await db.follow.count({ where: { followingId: author.id } })).toBe(1);
    expect(await isFollowing(db, reader.id, "user", author.username!)).toBe(true);

    await setFollow(db, reader.id, "tag", t.slug, true);
    expect(await isFollowing(db, reader.id, "tag", t.slug)).toBe(true);
    await setFollow(db, reader.id, "tag", t.slug, false);
    await setFollow(db, reader.id, "tag", t.slug, false);
    expect(await isFollowing(db, reader.id, "tag", t.slug)).toBe(false);
  });

  it("refuses yourself, unknown targets and banned users", async () => {
    const [reader, banned] = [await user(), await user({ bannedAt: new Date() })];
    expect(await setFollow(db, reader.id, "user", reader.username!, true)).toEqual({
      ok: false,
      problem: "self",
    });
    expect((await setFollow(db, reader.id, "user", banned.username!, true)).ok).toBe(false);
    expect((await setFollow(db, reader.id, "tag", `nope-${run}`, true)).ok).toBe(false);
  });

  it("Following feed shows only followed authors and tags, newest first", async () => {
    const [reader, followed, other, t] = [await user(), await user(), await user(), await tag()];
    const byFollowed = await article(followed.id);
    const tagged = await article(other.id, t.id);
    await article(other.id);
    await setFollow(db, reader.id, "user", followed.username!, true);
    await setFollow(db, reader.id, "tag", t.slug, true);

    const query = { sort: "following", period: "week", tag: null, page: 1 } as const;
    const feed = await loadFeed(db, query, reader.id);
    expect(feed.featured).toBeNull();
    expect(feed.articles.map((a) => a.id)).toEqual([byFollowed.id, tagged.id]);
    expect((await loadFeed(db, query)).articles).toEqual([]);
  });
});
