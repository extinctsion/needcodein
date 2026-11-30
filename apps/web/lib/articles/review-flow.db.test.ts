// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database
// (CI's database job sets it). Each run creates its own users, so it never touches seed data.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadDashboard } from "./dashboard";
import { loadArticleForEditor, saveDraft } from "./drafts";
import { saveRevision, submitForReview } from "./review-flow";

const url = process.env.TEST_DATABASE_URL;
const BODY = "A body long enough to submit. ".repeat(10);

describe.skipIf(!url)("review flow", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);
  let n = 0;

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  async function newUser(role: "USER" | "REVIEWER" | "ADMIN" = "USER") {
    const name = `f${run}-${++n}`;
    const user = await db.user.create({
      data: { email: `${name}@example.com`, username: name, role },
    });
    return { id: user.id, role: user.role };
  }

  async function draft(authorId: string, fields: Record<string, unknown> = {}) {
    const result = await saveDraft({ db, media: null }, authorId, {
      id: null,
      expectedUpdatedAt: null,
      fields: {
        title: "Design a cache",
        bodyMarkdown: BODY,
        coverUrl: null,
        topicId: null,
        tags: [],
        ...fields,
      },
    });
    if (!result.ok) throw new Error(result.message);
    return result;
  }

  async function published(authorId: string) {
    return db.article.create({
      data: {
        authorId,
        slug: `live-${++n}`,
        title: "Live title",
        bodyMarkdown: BODY,
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });
  }

  describe("submitting an article", () => {
    it("moves a draft to SUBMITTED, after which it can't be edited", async () => {
      const author = await newUser();
      const saved = await draft(author.id);
      const result = await submitForReview({ db }, author, {
        id: saved.id,
        expectedUpdatedAt: saved.updatedAt,
      });
      expect(result).toEqual({ ok: true, kind: "article" });
      const row = await db.article.findUniqueOrThrow({ where: { id: saved.id } });
      expect(row.status).toBe("SUBMITTED");
      expect(row.submittedAt).toBeInstanceOf(Date);

      const edit = await saveDraft({ db, media: null }, author.id, {
        id: saved.id,
        expectedUpdatedAt: row.updatedAt.toISOString(),
        fields: { title: "x", bodyMarkdown: "y", coverUrl: null, topicId: null, tags: [] },
      });
      expect(edit).toMatchObject({ ok: false, problem: "not_editable" });

      const again = await submitForReview({ db }, author, {
        id: saved.id,
        expectedUpdatedAt: row.updatedAt.toISOString(),
      });
      expect(again).toMatchObject({ ok: false, problem: "not_allowed" });
    });

    it("resubmits after changes were requested, and shows the reviewer's note", async () => {
      const author = await newUser();
      const reviewer = await newUser("REVIEWER");
      const saved = await draft(author.id);
      await db.article.update({ where: { id: saved.id }, data: { status: "CHANGES_REQUESTED" } });
      await db.reviewNote.create({
        data: {
          articleId: saved.id,
          reviewerId: reviewer.id,
          decision: "CHANGES_REQUESTED",
          note: "Add capacity estimates.",
        },
      });

      const loaded = await loadArticleForEditor(db, author.id, saved.id);
      expect(loaded?.latestNote).toMatchObject({ note: "Add capacity estimates." });
      const dashboard = await loadDashboard(db, author.id, "changes");
      expect(dashboard.articles.map((a) => a.id)).toEqual([saved.id]);
      expect(dashboard.articles[0]!.highlightedNote).toMatchObject({
        decision: "CHANGES_REQUESTED",
        note: "Add capacity estimates.",
      });
      expect(dashboard.counts.changes).toBe(1);

      const result = await submitForReview({ db }, author, {
        id: saved.id,
        expectedUpdatedAt: loaded!.updatedAt,
      });
      expect(result).toEqual({ ok: true, kind: "article" });
    });

    it("refuses stale versions, incomplete drafts, other authors and missing articles", async () => {
      const author = await newUser();
      const other = await newUser();
      const saved = await draft(author.id);

      expect(
        await submitForReview({ db }, author, {
          id: saved.id,
          expectedUpdatedAt: "2020-01-01T00:00:00.000Z",
        }),
      ).toMatchObject({ ok: false, problem: "conflict" });
      expect(
        await submitForReview({ db }, other, { id: saved.id, expectedUpdatedAt: saved.updatedAt }),
      ).toMatchObject({ ok: false, problem: "not_found" });
      expect(
        await submitForReview({ db }, author, { id: "nope", expectedUpdatedAt: null }),
      ).toMatchObject({ ok: false, problem: "not_found" });

      const short = await draft(author.id, { bodyMarkdown: "Too short." });
      expect(
        await submitForReview({ db }, author, { id: short.id, expectedUpdatedAt: short.updatedAt }),
      ).toMatchObject({ ok: false, problem: "incomplete" });
      expect((await db.article.findUniqueOrThrow({ where: { id: short.id } })).status).toBe(
        "DRAFT",
      );
    });

    it("never lets an author move their own article past review", async () => {
      const author = await newUser("ADMIN"); // even an admin author
      const saved = await draft(author.id);
      for (const status of ["IN_REVIEW", "REJECTED", "ARCHIVED"] as const) {
        await db.article.update({ where: { id: saved.id }, data: { status } });
        const row = await db.article.findUniqueOrThrow({ where: { id: saved.id } });
        expect(
          await submitForReview({ db }, author, {
            id: saved.id,
            expectedUpdatedAt: row.updatedAt.toISOString(),
          }),
        ).toMatchObject({ ok: false, problem: "not_allowed" });
      }
    });
  });

  describe("editing a published article", () => {
    it("saves edits as a revision and leaves the live article alone", async () => {
      const author = await newUser();
      const article = await published(author.id);

      const first = await saveRevision({ db }, author.id, {
        articleId: article.id,
        expectedUpdatedAt: null,
        fields: { title: "New title", bodyMarkdown: `${BODY} More.` },
      });
      expect(first).toMatchObject({ ok: true, status: "DRAFT" });
      if (!first.ok) return;

      const second = await saveRevision({ db }, author.id, {
        articleId: article.id,
        expectedUpdatedAt: first.updatedAt,
        // Tags are fixed once published: proposals sent with an edit are ignored.
        fields: { title: "Newer title", bodyMarkdown: `${BODY} More.`, proposedTags: ["redis"] },
      });
      expect(second.ok).toBe(true);
      if (!second.ok) return;

      const live = await db.article.findUniqueOrThrow({ where: { id: article.id } });
      expect(live).toMatchObject({ title: "Live title", status: "PUBLISHED", proposedTags: [] });
      const revisions = await db.articleRevision.findMany({ where: { articleId: article.id } });
      expect(revisions).toHaveLength(1);
      expect(revisions[0]).toMatchObject({ title: "Newer title", status: "DRAFT" });

      const loaded = await loadArticleForEditor(db, author.id, article.id);
      expect(loaded).toMatchObject({
        status: "PUBLISHED",
        title: "Newer title",
        revision: { status: "DRAFT" },
        updatedAt: second.updatedAt,
      });

      const submitted = await submitForReview({ db }, author, {
        id: article.id,
        expectedUpdatedAt: second.updatedAt,
      });
      expect(submitted).toEqual({ ok: true, kind: "revision" });
      const pending = await db.articleRevision.findFirstOrThrow({
        where: { articleId: article.id },
      });
      expect(pending.status).toBe("PENDING");
      expect(pending.submittedAt).toBeInstanceOf(Date);

      // In review: no more edits until the reviewers reply.
      const locked = await saveRevision({ db }, author.id, {
        articleId: article.id,
        expectedUpdatedAt: pending.updatedAt.toISOString(),
        fields: { title: "x", bodyMarkdown: BODY },
      });
      expect(locked).toMatchObject({ ok: false, problem: "not_editable" });
      expect((await db.article.findUniqueOrThrow({ where: { id: article.id } })).title).toBe(
        "Live title",
      );
    });

    it("lets two tabs race without creating two revisions", async () => {
      const author = await newUser();
      const article = await published(author.id);
      const save = (title: string) =>
        saveRevision({ db }, author.id, {
          articleId: article.id,
          expectedUpdatedAt: null,
          fields: { title, bodyMarkdown: BODY },
        });
      const results = await Promise.all([save("Tab A"), save("Tab B")]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok)).toMatchObject([{ problem: "conflict" }]);
      expect(await db.articleRevision.count({ where: { articleId: article.id } })).toBe(1);
    });

    it("refuses an edit identical to the live article", async () => {
      const author = await newUser();
      const article = await published(author.id);
      const saved = await saveRevision({ db }, author.id, {
        articleId: article.id,
        expectedUpdatedAt: null,
        fields: { title: "Live title", bodyMarkdown: BODY },
      });
      if (!saved.ok) throw new Error(saved.message);
      expect(
        await submitForReview({ db }, author, {
          id: article.id,
          expectedUpdatedAt: saved.updatedAt,
        }),
      ).toMatchObject({ ok: false, problem: "unchanged" });
    });

    it("only revises published articles, and only the author's own", async () => {
      const author = await newUser();
      const other = await newUser();
      const article = await published(author.id);
      const input = {
        articleId: article.id,
        expectedUpdatedAt: null,
        fields: { title: "x", bodyMarkdown: "y" },
      };
      expect(await saveRevision({ db }, other.id, input)).toMatchObject({ problem: "not_found" });
      const saved = await draft(author.id);
      expect(
        await saveRevision({ db }, author.id, { ...input, articleId: saved.id }),
      ).toMatchObject({ problem: "not_editable" });
    });
  });
});
