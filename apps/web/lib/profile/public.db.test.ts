// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, FEATURED_AUTHOR_BADGE, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBookmarks, loadProfile, loadProfileComments, loadProfilePosts } from "./public";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("profile", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);
  let n = 0;
  const noTag = () => {};

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  const user = (extra: { bannedAt?: Date; deletedAt?: Date } = {}) =>
    db.user.create({
      data: {
        email: `p${run}-${++n}@example.com`,
        username: `p${run}-${n}`,
        name: `User ${n}`,
        githubUrl: "https://github.com/someone",
        ...extra,
      },
    });
  const article = (authorId: string, status: "PUBLISHED" | "DRAFT" = "PUBLISHED") =>
    db.article.create({
      data: {
        authorId,
        slug: `a-${run}-${++n}`,
        title: `Article ${n}`,
        bodyMarkdown: "Body.",
        status,
        publishedAt: status === "PUBLISHED" ? new Date(Date.now() - n * 1000) : null,
      },
    });

  it("shows header, stats and badges, counting only published work", async () => {
    const author = await user();
    const fan = await user();
    const [featured, plain] = [await article(author.id), await article(author.id)];
    await article(author.id, "DRAFT");
    const track = await db.track.create({
      data: {
        slug: `t-${run}-${++n}`,
        title: "Track",
        position: 1000 + n,
        publishedAt: new Date(),
      },
    });
    await db.topic.create({
      data: {
        trackId: track.id,
        slug: `topic-${n}`,
        title: "Design Uber",
        position: 1,
        featuredArticleId: featured.id,
      },
    });
    const badge = await db.badge.upsert({
      where: { slug: FEATURED_AUTHOR_BADGE },
      update: {},
      create: { slug: FEATURED_AUTHOR_BADGE, name: "Featured Author", description: "Featured." },
    });
    await db.userBadge.create({
      data: { userId: author.id, badgeId: badge.id, articleId: featured.id },
    });
    await db.reaction.create({ data: { userId: fan.id, articleId: plain.id, type: "LIKE" } });
    await db.follow.create({ data: { followerId: fan.id, followingId: author.id } });

    const profile = await loadProfile(db, author.username!.toUpperCase(), noTag);
    expect(profile).toMatchObject({
      username: author.username,
      links: [{ href: "https://github.com/someone", label: "github.com/someone" }],
      stats: { articles: 2, featured: 1, reactions: 1, followers: 1 },
    });
    expect(profile!.badges[0]).toMatchObject({
      slug: FEATURED_AUTHOR_BADGE,
      count: 1,
      articles: [{ title: featured.title }],
    });

    const posts = await loadProfilePosts(db, author.id, author.username!);
    expect(posts.map((p) => [p.title, p.featuredTopic])).toEqual([
      [featured.title, "Design Uber"],
      [plain.title, null],
    ]);
  });

  it("has no profile for banned or deleted users", async () => {
    const banned = await user({ bannedAt: new Date() });
    const deleted = await user({ deletedAt: new Date() });
    expect(await loadProfile(db, banned.username!, noTag)).toBeNull();
    expect(await loadProfile(db, deleted.username!, noTag)).toBeNull();
  });

  it("lists visible comments and bookmarks on published articles only", async () => {
    const reader = await user();
    const author = await user();
    const live = await article(author.id);
    const draft = await article(author.id, "DRAFT");
    await db.comment.createMany({
      data: [
        { articleId: live.id, authorId: reader.id, body: "Visible" },
        { articleId: live.id, authorId: reader.id, body: "Hidden", hiddenAt: new Date() },
        { articleId: draft.id, authorId: reader.id, body: "On a draft" },
      ],
    });
    await db.bookmark.createMany({
      data: [
        { userId: reader.id, articleId: live.id },
        { userId: reader.id, articleId: draft.id },
      ],
    });

    expect((await loadProfileComments(db, reader.id)).map((c) => c.body)).toEqual(["Visible"]);
    expect((await loadBookmarks(db, reader.id)).map((b) => b.title)).toEqual([live.title]);
  });
});
