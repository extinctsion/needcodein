// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
// Other tests share the database, so every query here includes a word made for this run.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadSearch } from "./public";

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
      data: { slug: `t-${word}`, title: "Track", position: 9000 },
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
    const { articles } = await loadSearch(db, `${word} fan-out`);
    expect(articles.map((a) => a.title)).toEqual([`Title ${word} fan-out`, "Body mention"]);
  });

  it("highlights matches in a Markdown-free snippet", async () => {
    const { articles } = await loadSearch(db, `${word} fan-out`);
    const snippet = articles[1]!.snippet;
    expect(snippet.filter((p) => p.hit).map((p) => p.text.toLowerCase())).toContain(word);
    expect(snippet.map((p) => p.text).join("")).not.toContain("##");
  });

  it("finds articles, topics and tags through topic and tag names", async () => {
    const byTopic = await loadSearch(db, `${word}land`);
    expect(byTopic.articles.map((a) => a.title)).toEqual(["Topic only"]);
    expect(byTopic.topics).toEqual([
      { title: `Design ${word}land`, href: `/t-${word}/topic`, trackTitle: "Track" },
    ]);
    const byTag = await loadSearch(db, `${word}tag`);
    expect(byTag.articles.map((a) => a.title)).toEqual(["Tag only"]);
    expect(byTag.tags).toEqual([{ slug: `${word}-tag`, name: `${word}tag` }]);
  });

  it("returns nothing for empty or stop-word-only queries", async () => {
    expect(await loadSearch(db, "")).toEqual({ articles: [], topics: [], tags: [] });
    expect((await loadSearch(db, "the and")).articles).toEqual([]);
  });
});
