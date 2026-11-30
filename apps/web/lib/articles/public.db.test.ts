// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type ArticleStatus, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadArticlePage } from "./public";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("loadArticlePage", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);
  let n = 0;
  const tags: string[] = [];
  const tag = (...added: string[]) => tags.push(...added);
  const load = (username: string, slug: string) => loadArticlePage(db, username, slug, tag);

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  async function user(extra: { deletedAt?: Date; name?: string } = {}) {
    const username = `p${run}-${++n}`;
    return db.user.create({
      data: {
        email: `${username}@example.com`,
        username,
        name: extra.name ?? `Writer ${n}`,
        ...extra,
      },
    });
  }

  async function article(
    authorId: string,
    status: ArticleStatus,
    extra: { topicId?: string; rankInTopic?: number; title?: string } = {},
  ) {
    return db.article.create({
      data: {
        authorId,
        slug: `a-${++n}`,
        title: extra.title ?? `Article ${n}`,
        bodyMarkdown: "Intro paragraph.\n\n## First\n\nText.\n\n## Second\n\nMore text.",
        status,
        publishedAt: status === "PUBLISHED" ? new Date() : null,
        topicId: extra.topicId,
        rankInTopic: extra.rankInTopic,
      },
    });
  }

  it("shows published articles only", async () => {
    const author = await user();
    for (const status of [
      "DRAFT",
      "SUBMITTED",
      "IN_REVIEW",
      "CHANGES_REQUESTED",
      "REJECTED",
      "ARCHIVED",
    ] as const) {
      const hidden = await article(author.id, status);
      expect(await load(author.username!, hidden.slug), status).toBeNull();
    }
    const live = await article(author.id, "PUBLISHED");
    const page = await load(author.username!, live.slug);
    expect(page).toMatchObject({
      id: live.id,
      title: live.title,
      href: `/@${author.username}/${live.slug}`,
      description: "Intro paragraph.",
      topic: null,
      otherApproaches: [],
      nextInTrack: null,
    });
    expect(page!.headings.map((h) => h.text)).toEqual(["First", "Second"]);
    expect(page!.html).toContain('id="first"');
    expect(tags).toContain(`article:${live.id}`);
  });

  it("matches the username in any case, but not another author's slug", async () => {
    const author = await user();
    const other = await user();
    const live = await article(author.id, "PUBLISHED");
    expect(await load(author.username!.toUpperCase(), live.slug)).not.toBeNull();
    expect(await load(other.username!, live.slug)).toBeNull();
  });

  it("keeps articles by deleted users up, credited to 'Deleted user'", async () => {
    const author = await user({ deletedAt: new Date(), name: "Real Name" });
    const live = await article(author.id, "PUBLISHED");
    const page = await load(author.username!, live.slug);
    expect(page?.author).toMatchObject({
      name: "Deleted user",
      username: null,
      bio: null,
      badges: [],
    });
  });

  it("lists other approaches, featured first, and the next topic in the track", async () => {
    const track = await db.track.create({
      data: { slug: `track-${run}`, title: "System Design", position: 99, publishedAt: new Date() },
    });
    const [first, , third] = await Promise.all(
      [1, 2, 3].map((position) =>
        db.topic.create({
          data: {
            trackId: track.id,
            slug: `t${position}-${run}`,
            title: `Topic ${position}`,
            position,
          },
        }),
      ),
    );
    const author = await user();
    const featured = await article(author.id, "PUBLISHED", {
      topicId: first!.id,
      title: "Featured",
    });
    await article(author.id, "PUBLISHED", {
      topicId: first!.id,
      rankInTopic: 1,
      title: "Ranked",
    });
    const unranked = await article(author.id, "PUBLISHED", {
      topicId: first!.id,
      title: "Unranked",
    });
    await article(author.id, "DRAFT", { topicId: first!.id, title: "Draft" });
    await db.topic.update({ where: { id: first!.id }, data: { featuredArticleId: featured.id } });
    // Topic 2 has no featured article, so "next" skips to topic 3.
    const next = await article(author.id, "PUBLISHED", { topicId: third!.id });
    await db.topic.update({ where: { id: third!.id }, data: { featuredArticleId: next.id } });

    const page = await load(author.username!, unranked.slug);
    expect(page?.topic).toMatchObject({
      title: "Topic 1",
      featured: false,
      track: { title: "System Design" },
    });
    expect(page?.otherApproaches.map((a) => a.title)).toEqual(["Featured", "Ranked"]);
    expect(page?.nextInTrack).toEqual({
      topicTitle: "Topic 3",
      trackTitle: "System Design",
      href: `/@${author.username}/${next.slug}`,
    });

    const featuredPage = await load(author.username!, featured.slug);
    expect(featuredPage?.topic?.featured).toBe(true);
    expect(featuredPage?.otherApproaches.map((a) => a.title)).toEqual(["Ranked", "Unranked"]);
    expect(tags).toEqual(expect.arrayContaining([`topic:${first!.id}`, `track:${track.id}`]));
  });

  it("counts badges and marks Featured Authors", async () => {
    const author = await user();
    const badge = await db.badge.upsert({
      where: { slug: "featured-author" },
      create: { slug: "featured-author", name: "Featured Author", description: "Test" },
      update: {},
    });
    const a1 = await article(author.id, "PUBLISHED");
    const a2 = await article(author.id, "PUBLISHED");
    for (const a of [a1, a2]) {
      await db.userBadge.create({
        data: { userId: author.id, badgeId: badge.id, articleId: a.id },
      });
    }
    const page = await load(author.username!, a1.slug);
    expect(page?.author.isFeaturedAuthor).toBe(true);
    expect(page?.author.badges).toContainEqual({
      slug: "featured-author",
      name: badge.name,
      count: 2,
    });
  });
});
