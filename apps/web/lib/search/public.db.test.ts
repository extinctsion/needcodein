// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
// Other tests share the database, so every query here includes a word made for this run.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAGE_SIZE } from "@/lib/feed/query";
import { SUGGESTION_LIMIT, loadSearch, loadSuggestions } from "./public";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("loadSearch", () => {
  let db: PrismaClient;
  // Letters only, so Postgres keeps it as one word.
  const word = `zq${randomUUID()
    .replace(/[^a-f]/g, "")
    .slice(0, 10)}`;
  let authorId: string;

  beforeAll(async () => {
    db = createPrismaClient(url);
    const username = `s-${word}`;
    authorId = (
      await db.user.create({ data: { email: `${username}@example.com`, username, name: "S" } })
    ).id;
    const track = await db.track.create({
      data: { slug: `t-${word}`, title: "Track", position: 9000, publishedAt: new Date() },
    });
    const topic = await db.topic.create({
      data: { trackId: track.id, slug: "topic", title: `Design ${word}land`, position: 1 },
    });
    const tag = await db.tag.create({ data: { slug: `${word}-tag`, name: `${word}tag` } });
    const article = (title: string, body: string, extra = {}) =>
      db.article.create({
        data: {
          authorId,
          slug: randomUUID(),
          title,
          bodyMarkdown: body,
          status: "PUBLISHED",
          publishedAt: new Date(),
          ...extra,
        },
      });
    await article(`Body mention`, `Intro.\n\n## Part\n\nWe use ${word} fan-out here.`);
    await article(`Title ${word} fan-out`, "Nothing else.");
    await article("Topic only", "Plain.", { topicId: topic.id });
    await article("Tag only", "Plain.", { tags: { create: { tagId: tag.id } } });
    await article(`Draft ${word}`, "Hidden.", { status: "DRAFT" });
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it("ranks title matches above body matches and leaves drafts out", async () => {
    const { articles } = await loadSearch(db, { q: `${word} fan-out`, page: 1 });
    expect(articles.map((a) => a.title)).toEqual([`Title ${word} fan-out`, "Body mention"]);
  });

  it("highlights matches in a Markdown-free snippet", async () => {
    const { articles } = await loadSearch(db, { q: `${word} fan-out`, page: 1 });
    const snippet = articles[1]!.snippet;
    expect(snippet.filter((p) => p.hit).map((p) => p.text.toLowerCase())).toContain(word);
    expect(snippet.map((p) => p.text).join("")).not.toContain("##");
  });

  it("finds articles, topics and tags through topic and tag names", async () => {
    const byTopic = await loadSearch(db, { q: `${word}land`, page: 1 });
    expect(byTopic.articles.map((a) => a.title)).toEqual(["Topic only"]);
    expect(byTopic.topics).toEqual([
      { title: `Design ${word}land`, href: `/t-${word}/topic`, trackTitle: "Track" },
    ]);
    const byTag = await loadSearch(db, { q: `${word}tag`, page: 1 });
    expect(byTag.articles.map((a) => a.title)).toEqual(["Tag only"]);
    expect(byTag.tags).toEqual([{ slug: `${word}-tag`, name: `${word}tag` }]);
  });

  it("leaves out topics in hidden tracks", async () => {
    const hidden = await db.track.create({
      data: { slug: `h-${word}`, title: "Hidden", position: 9001 },
    });
    await db.topic.create({
      data: { trackId: hidden.id, slug: "topic", title: `Secret ${word}hid`, position: 1 },
    });
    expect((await loadSearch(db, { q: `${word}hid`, page: 1 })).topics).toEqual([]);
    expect(await loadSuggestions(db, `${word}hid`)).toEqual([]);
  });

  it("pages like the feed", async () => {
    const many = `${word}many`;
    await db.article.createMany({
      data: Array.from({ length: PAGE_SIZE + 1 }, (_, i) => ({
        authorId,
        slug: `${many}-${i}`,
        title: `${many} ${i}`,
        bodyMarkdown: "x",
        status: "PUBLISHED" as const,
        publishedAt: new Date(),
      })),
    });
    const first = await loadSearch(db, { q: many, page: 1 });
    expect([first.articles.length, first.hasMore]).toEqual([PAGE_SIZE, true]);
    const second = await loadSearch(db, { q: many, page: 2 });
    expect([second.articles.length, second.hasMore]).toEqual([PAGE_SIZE + 1, false]);
  });

  it("suggests topic, then article titles from a prefix", async () => {
    // Other articles in this run share the prefix too; the first two are the best matches.
    const suggestions = await loadSuggestions(db, word.slice(0, -2));
    expect(suggestions.slice(0, 2)).toEqual([`Design ${word}land`, `Title ${word} fan-out`]);
    expect(suggestions).toHaveLength(SUGGESTION_LIMIT);
    expect(await loadSuggestions(db, "?!")).toEqual([]);
  });

  it("returns nothing for empty or stop-word-only queries", async () => {
    expect(await loadSearch(db, { q: "", page: 1 })).toEqual({
      articles: [],
      topics: [],
      tags: [],
      hasMore: false,
    });
    expect((await loadSearch(db, { q: "the and", page: 1 })).articles).toEqual([]);
  });
});
