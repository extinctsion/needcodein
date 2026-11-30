// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
// Other tests share the database, so every feed query here filters on a tag made for this run.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadFeed, loadFeedSidebar } from "./public";
import { PAGE_SIZE, type FeedQuery } from "./query";

const url = process.env.TEST_DATABASE_URL;
const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!url)("loadFeed", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);
  let n = 0;
  let tagId: string;
  const tag = `feed-${run}`;
  const query = (extra: Partial<FeedQuery> = {}): FeedQuery => ({
    sort: "latest",
    period: "week",
    tag,
    page: 1,
    ...extra,
  });

  beforeAll(async () => {
    db = createPrismaClient(url);
    tagId = (await db.tag.create({ data: { slug: tag, name: `Feed ${run}` } })).id;
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  async function user() {
    const username = `f${run}-${++n}`;
    return db.user.create({
      data: { email: `${username}@example.com`, username, name: `Writer ${n}` },
    });
  }

  async function article(
    authorId: string,
    extra: { daysAgo?: number; status?: "PUBLISHED" | "DRAFT"; reactions?: string[] } = {},
  ) {
    const created = await db.article.create({
      data: {
        authorId,
        slug: `a-${++n}`,
        title: `Article ${n}`,
        bodyMarkdown: "Intro paragraph.",
        status: extra.status ?? "PUBLISHED",
        publishedAt: new Date(Date.now() - (extra.daysAgo ?? 0) * DAY),
        tags: { create: { tagId } },
      },
    });
    for (const userId of extra.reactions ?? []) {
      await db.reaction.create({ data: { userId, articleId: created.id, type: "LIKE" } });
    }
    return created;
  }

  it("lists published articles in each sort", async () => {
    const author = await user();
    const fans = await Promise.all([user(), user(), user()]);
    const old = await article(author.id, { daysAgo: 20, reactions: fans.map((f) => f.id) });
    const popular = await article(author.id, { daysAgo: 1, reactions: [fans[0]!.id, fans[1]!.id] });
    const fresh = await article(author.id, { daysAgo: 0 });
    await article(author.id, { status: "DRAFT" });

    const ids = async (q: FeedQuery) => (await loadFeed(db, q)).articles.map((a) => a.id);
    expect(await ids(query())).toEqual([fresh.id, popular.id, old.id]);
    expect(await ids(query({ sort: "top", period: "all" }))).toEqual([
      old.id,
      popular.id,
      fresh.id,
    ]);
    expect(await ids(query({ sort: "top", period: "week" }))).toEqual([popular.id, fresh.id]);
    // Relevant: two reactions yesterday beat none today, and three 20 days ago.
    expect(await ids(query({ sort: "relevant" }))).toEqual([popular.id, fresh.id, old.id]);

    const card = (await loadFeed(db, query())).articles[0]!;
    expect(card).toMatchObject({
      href: `/@${author.username}/${fresh.slug}`,
      author: { name: author.name, username: author.username },
      tags: [tag],
      reactions: 0,
      comments: 0,
    });
  });

  it("pages with Load more", async () => {
    const author = await user();
    const pageTag = `page-${run}`;
    const pageTagId = (await db.tag.create({ data: { slug: pageTag, name: pageTag } })).id;
    for (let i = 0; i <= PAGE_SIZE; i++) {
      await db.article.create({
        data: {
          authorId: author.id,
          slug: `p-${++n}`,
          title: `P ${n}`,
          bodyMarkdown: "x",
          status: "PUBLISHED",
          publishedAt: new Date(Date.now() - i * 1000),
          tags: { create: { tagId: pageTagId } },
        },
      });
    }
    const first = await loadFeed(db, query({ tag: pageTag }));
    expect(first.articles).toHaveLength(PAGE_SIZE);
    expect(first.hasMore).toBe(true);
    const second = await loadFeed(db, query({ tag: pageTag, page: 2 }));
    expect(second.articles).toHaveLength(PAGE_SIZE + 1);
    expect(second.hasMore).toBe(false);
  });

  it("puts the newest featured article on top of Relevant, once", async () => {
    const author = await user();
    const track = await db.track.create({
      data: {
        slug: `t-${run}`,
        title: `Track ${run}`,
        position: 1000 + n,
        publishedAt: new Date(),
      },
    });
    const topic = await db.topic.create({
      data: { trackId: track.id, slug: "twitter", title: "Design Twitter", position: 1 },
    });
    const featured = await article(author.id, { daysAgo: 1 });
    await db.topic.update({ where: { id: topic.id }, data: { featuredArticleId: featured.id } });

    const feed = await loadFeed(db, query({ sort: "relevant" }));
    expect(feed.featured).toMatchObject({
      id: featured.id,
      description: "Intro paragraph.",
      topic: { title: "Design Twitter", href: `/t-${run}/twitter`, trackTitle: track.title },
    });
    expect(feed.articles.map((a) => a.id)).not.toContain(featured.id);
    expect((await loadFeed(db, query())).featured).toBeNull();

    const sidebar = await loadFeedSidebar(db);
    expect(sidebar.tracks).toContainEqual({
      title: track.title,
      href: `/t-${run}`,
      topics: ["Design Twitter"],
    });
    expect(sidebar.wanted.map((w) => w.title)).not.toContain(`Design Twitter`);
  });

  // Last: its articles carry this run's tag too, so the sort tests above would see them.
  it("Following lists only followed authors and tags, newest first", async () => {
    const [reader, followed, other] = [await user(), await user(), await user()];
    const followedTag = await db.tag.create({ data: { slug: `ft-${run}`, name: "Followed" } });
    const byFollowed = await article(followed.id, { daysAgo: 2 });
    const tagged = await article(other.id, { daysAgo: 1 });
    await db.articleTag.create({ data: { articleId: tagged.id, tagId: followedTag.id } });
    await article(other.id); // neither followed author nor followed tag
    await article(followed.id, { status: "DRAFT" });
    await db.follow.create({ data: { followerId: reader.id, followingId: followed.id } });
    await db.tagFollow.create({ data: { userId: reader.id, tagId: followedTag.id } });

    const following = query({ sort: "following", tag: null });
    const ids = (await loadFeed(db, following, reader.id)).articles.map((a) => a.id);
    expect(ids).toEqual([tagged.id, byFollowed.id]);
    expect((await loadFeed(db, following, null)).articles).toEqual([]);
  });
});
