// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type ArticleStatus, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadSitemapData } from "@/lib/seo";
import { loadTopicPage, loadTrackPage } from "./public";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("track and topic pages", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);
  let n = 0;
  let tags: string[] = [];
  const tag = (...added: string[]) => tags.push(...added);

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  async function setup() {
    const author = await db.user.create({
      data: { email: `t${run}-${++n}@example.com`, username: `t${run}-${n}`, name: "Writer" },
    });
    const track = await db.track.create({
      data: {
        slug: `track-${run}-${++n}`,
        title: "Track",
        position: 100 + n,
        publishedAt: new Date(),
      },
    });
    const topic = (position: number) =>
      db.topic.create({
        data: { trackId: track.id, slug: `topic-${++n}`, title: `Topic ${n}`, position },
      });
    const article = (topicId: string, status: ArticleStatus, rankInTopic?: number) =>
      db.article.create({
        data: {
          authorId: author.id,
          topicId,
          slug: `a-${++n}`,
          title: `Article ${n}`,
          bodyMarkdown: "Body.",
          status,
          rankInTopic,
          publishedAt: status === "PUBLISHED" ? new Date() : null,
        },
      });
    return { author, track, topic, article };
  }

  it("lists topics in position order with their featured article", async () => {
    const { author, track, topic, article } = await setup();
    const second = await topic(2);
    const first = await topic(1);
    const featured = await article(first.id, "PUBLISHED");
    await db.topic.update({ where: { id: first.id }, data: { featuredArticleId: featured.id } });

    tags = [];
    const page = await loadTrackPage(db, track.slug, tag);
    expect(page).toMatchObject({
      id: track.id,
      topics: [
        {
          title: first.title,
          href: `/${track.slug}/${first.slug}`,
          featured: { title: featured.title, authorName: "Writer" },
        },
        { title: second.title, featured: null },
      ],
    });
    expect(tags).toEqual(
      expect.arrayContaining([
        `track:${track.id}`,
        `topic:${first.id}`,
        `topic:${second.id}`,
        `article:${featured.id}`,
        `user:${author.id}`,
      ]),
    );
  });

  it("points a topic at its featured article, and follows a change of featured article", async () => {
    const { author, track, topic, article } = await setup();
    const t = await topic(1);
    const one = await article(t.id, "PUBLISHED");
    const two = await article(t.id, "PUBLISHED");
    await db.topic.update({ where: { id: t.id }, data: { featuredArticleId: one.id } });

    tags = [];
    expect(await loadTopicPage(db, track.slug, t.slug, tag)).toMatchObject({
      featured: { username: author.username, slug: one.slug },
      alternatives: [],
    });
    expect(tags).toContain(`topic:${t.id}`);

    await db.topic.update({ where: { id: t.id }, data: { featuredArticleId: two.id } });
    expect(await loadTopicPage(db, track.slug, t.slug, tag)).toMatchObject({
      featured: { slug: two.slug },
    });
  });

  it("lists published alternatives when there is no live featured article", async () => {
    const { track, topic, article } = await setup();
    const t = await topic(1);
    const archived = await article(t.id, "ARCHIVED");
    await db.topic.update({ where: { id: t.id }, data: { featuredArticleId: archived.id } });
    await article(t.id, "DRAFT");
    const later = await article(t.id, "PUBLISHED", 2);
    const sooner = await article(t.id, "PUBLISHED", 1);

    const page = await loadTopicPage(db, track.slug, t.slug, tag);
    expect(page).toMatchObject({ featured: null });
    expect(page && "alternatives" in page && page.alternatives.map((a) => a.title)).toEqual([
      sooner.title,
      later.title,
    ]);
  });

  it("is null for addresses that don't exist", async () => {
    const { track } = await setup();
    expect(await loadTrackPage(db, `missing-${run}`, tag)).toBeNull();
    expect(await loadTopicPage(db, track.slug, `missing-${run}`, tag)).toBeNull();
  });

  it("hides an unpublished track and its topics, and shows them once published", async () => {
    const { track, topic } = await setup();
    const t = await topic(1);
    await db.track.update({ where: { id: track.id }, data: { publishedAt: null } });

    tags = [];
    expect(await loadTrackPage(db, track.slug, tag)).toBeNull();
    expect(await loadTopicPage(db, track.slug, t.slug, tag)).toBeNull();
    // Revalidating `track:<id>` on publish refreshes both cached 404s.
    expect(tags.filter((x) => x === `track:${track.id}`)).toHaveLength(2);
    const sitemap = await loadSitemapData(db);
    expect(sitemap.tracks.map((x) => x.slug)).not.toContain(track.slug);

    await db.track.update({ where: { id: track.id }, data: { publishedAt: new Date() } });
    expect(await loadTrackPage(db, track.slug, tag)).not.toBeNull();
    expect(await loadTopicPage(db, track.slug, t.slug, tag)).not.toBeNull();
    expect((await loadSitemapData(db)).tracks.map((x) => x.slug)).toContain(track.slug);
  });
});
