// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database
// (CI's database job sets it). Each run creates its own rows, so it never touches seed data.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "./client";
import { FEATURED_AUTHOR_BADGE, FeatureArticleError, featureArticle } from "./featuring";
import type { PrismaClient } from "./generated/prisma/client";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("featureArticle", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);
  let badgeId: string;

  beforeAll(async () => {
    db = createPrismaClient(url);
    const badge = await db.badge.upsert({
      where: { slug: FEATURED_AUTHOR_BADGE },
      create: { slug: FEATURED_AUTHOR_BADGE, name: "Featured Author", description: "Test badge" },
      update: {},
    });
    badgeId = badge.id;
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  async function fixture(name: string) {
    const suffix = `${run}-${name}`;
    const track = await db.track.create({
      data: { slug: `t-${suffix}`, title: "Track", position: 0 },
    });
    const topic = await db.topic.create({
      data: {
        trackId: track.id,
        slug: `topic-${suffix}`,
        title: "Topic",
        position: 0,
        needsBetterArticle: true,
      },
    });
    const author = (n: string) =>
      db.user.create({
        data: {
          email: `${n}-${suffix}@example.com`,
          googleSub: `${n}-${suffix}`,
          username: `${n}-${suffix}`,
        },
      });
    const [alice, bob] = await Promise.all([author("alice"), author("bob")]);
    const article = (authorId: string, slug: string, status: "PUBLISHED" | "DRAFT" = "PUBLISHED") =>
      db.article.create({
        data: { authorId, topicId: topic.id, slug, title: slug, bodyMarkdown: "Body", status },
      });
    return { topic, alice, bob, article };
  }

  it("features an article, awards the badge and notifies the author", async () => {
    const { topic, alice, article } = await fixture("first");
    const a = await article(alice.id, "a");

    const result = await featureArticle(db, { topicId: topic.id, articleId: a.id });

    expect(result).toEqual({ changed: true, previousArticleId: null, badgeAwarded: true });
    const updated = await db.topic.findUniqueOrThrow({ where: { id: topic.id } });
    expect(updated.featuredArticleId).toBe(a.id);
    expect(updated.needsBetterArticle).toBe(false);
    expect(
      await db.userBadge.count({ where: { userId: alice.id, badgeId, articleId: a.id } }),
    ).toBe(1);
    const types = (await db.notification.findMany({ where: { userId: alice.id } }))
      .map((n) => n.type)
      .sort();
    expect(types).toEqual(["ARTICLE_FEATURED", "BADGE_EARNED"]);
  });

  it("is safe to call twice", async () => {
    const { topic, alice, article } = await fixture("twice");
    const a = await article(alice.id, "a");

    await featureArticle(db, { topicId: topic.id, articleId: a.id });
    const again = await featureArticle(db, { topicId: topic.id, articleId: a.id });

    expect(again).toEqual({ changed: false, previousArticleId: a.id, badgeAwarded: false });
    expect(await db.userBadge.count({ where: { userId: alice.id, badgeId } })).toBe(1);
    expect(await db.notification.count({ where: { userId: alice.id } })).toBe(2);
  });

  it("replaces the featured article and the previous author keeps their badge", async () => {
    const { topic, alice, bob, article } = await fixture("replace");
    const a = await article(alice.id, "a");
    const b = await article(bob.id, "b");
    await featureArticle(db, { topicId: topic.id, articleId: a.id });

    const result = await featureArticle(db, {
      topicId: topic.id,
      articleId: b.id,
      actorId: alice.id,
    });

    expect(result).toEqual({ changed: true, previousArticleId: a.id, badgeAwarded: true });
    expect((await db.topic.findUniqueOrThrow({ where: { id: topic.id } })).featuredArticleId).toBe(
      b.id,
    );
    expect((await db.article.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("PUBLISHED");
    expect(
      await db.userBadge.count({ where: { userId: alice.id, badgeId, articleId: a.id } }),
    ).toBe(1);
    const award = await db.userBadge.findFirstOrThrow({ where: { userId: bob.id, badgeId } });
    expect(award.awardedById).toBe(alice.id);
    const replaced = await db.notification.count({
      where: { userId: alice.id, type: "ARTICLE_REPLACED_AS_FEATURED" },
    });
    expect(replaced).toBe(1);
  });

  it("moves the previous featured article to the top of the alternatives", async () => {
    const { topic, alice, bob, article } = await fixture("rank");
    const a = await article(alice.id, "a");
    const b = await article(bob.id, "b");
    const c = await article(bob.id, "c");
    await db.article.update({ where: { id: c.id }, data: { rankInTopic: 0 } });
    await featureArticle(db, { topicId: topic.id, articleId: a.id });

    await featureArticle(db, { topicId: topic.id, articleId: b.id });

    const rank = async (id: string) =>
      (await db.article.findUniqueOrThrow({ where: { id } })).rankInTopic;
    expect(await rank(a.id)).toBe(0);
    expect(await rank(c.id)).toBe(1);
  });

  it("can skip the badge", async () => {
    const { topic, alice, article } = await fixture("no-badge");
    const a = await article(alice.id, "a");

    const result = await featureArticle(db, {
      topicId: topic.id,
      articleId: a.id,
      awardBadge: false,
    });

    expect(result).toEqual({ changed: true, previousArticleId: null, badgeAwarded: false });
    expect(await db.userBadge.count({ where: { userId: alice.id } })).toBe(0);
    const types = (await db.notification.findMany({ where: { userId: alice.id } })).map(
      (n) => n.type,
    );
    expect(types).toEqual(["ARTICLE_FEATURED"]);
  });

  it("joins the caller's transaction and rolls back with it", async () => {
    const { topic, alice, article } = await fixture("tx");
    const a = await article(alice.id, "a");

    await expect(
      db.$transaction(async (tx) => {
        await featureArticle(tx, { topicId: topic.id, articleId: a.id });
        throw new Error("caller failed");
      }),
    ).rejects.toThrow("caller failed");

    expect(
      (await db.topic.findUniqueOrThrow({ where: { id: topic.id } })).featuredArticleId,
    ).toBeNull();
    expect(await db.userBadge.count({ where: { userId: alice.id } })).toBe(0);
    expect(await db.notification.count({ where: { userId: alice.id } })).toBe(0);
  });

  it("rejects unpublished articles and articles from another topic, changing nothing", async () => {
    const { topic, alice, article } = await fixture("reject");
    const draft = await article(alice.id, "draft", "DRAFT");
    const other = await fixture("reject-other");
    const elsewhere = await other.article(other.alice.id, "elsewhere");

    await expect(featureArticle(db, { topicId: topic.id, articleId: draft.id })).rejects.toThrow(
      FeatureArticleError,
    );
    await expect(
      featureArticle(db, { topicId: topic.id, articleId: elsewhere.id }),
    ).rejects.toThrow(/another topic|belong/);

    expect(
      (await db.topic.findUniqueOrThrow({ where: { id: topic.id } })).featuredArticleId,
    ).toBeNull();
    expect(await db.userBadge.count({ where: { userId: alice.id } })).toBe(0);
  });
});
