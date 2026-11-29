// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type ArticleStatus, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createReport } from "./reports";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("reports", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);
  let n = 0;

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  async function user() {
    const username = `r${run}-${++n}`;
    return db.user.create({ data: { email: `${username}@example.com`, username, name: username } });
  }
  async function article(authorId: string, status: ArticleStatus = "PUBLISHED") {
    return db.article.create({
      data: {
        authorId,
        slug: `a-${++n}`,
        title: "T",
        bodyMarkdown: "Body",
        status,
        publishedAt: status === "PUBLISHED" ? new Date() : null,
      },
    });
  }

  it("keeps one open report per reader per target, and allows a new one once handled", async () => {
    const [author, reader] = [await user(), await user()];
    const a = await article(author.id);
    const input = { targetType: "ARTICLE" as const, targetId: a.id, reason: "SPAM" as const };

    // Two quick clicks at once still open a single report.
    const results = await Promise.all([
      createReport(db, reader.id, input),
      createReport(db, reader.id, input),
    ]);
    expect(results.map((r) => ("status" in r ? r.status : r.problem)).sort()).toEqual([
      "already_reported",
      "created",
    ]);
    expect(await db.report.count({ where: { articleId: a.id } })).toBe(1);

    await db.report.updateMany({ where: { articleId: a.id }, data: { status: "DISMISSED" } });
    expect(await createReport(db, reader.id, input)).toEqual({ status: "created" });
  });

  it("files comment reports with the note, and refuses own, hidden and unpublished targets", async () => {
    const [author, reader] = [await user(), await user()];
    const a = await article(author.id);
    const comment = await db.comment.create({
      data: { articleId: a.id, authorId: author.id, body: "hi" },
    });
    const target = { targetType: "COMMENT" as const, targetId: comment.id };

    expect(await createReport(db, reader.id, { ...target, reason: "OTHER" })).toEqual({
      problem: "note_required",
    });
    expect(
      await createReport(db, reader.id, { ...target, reason: "OTHER", note: "  off topic  " }),
    ).toEqual({ status: "created" });
    const report = await db.report.findFirstOrThrow({ where: { commentId: comment.id } });
    expect(report).toMatchObject({ reporterId: reader.id, reason: "OTHER", note: "off topic" });

    expect(await createReport(db, author.id, { ...target, reason: "SPAM" })).toEqual({
      problem: "own",
    });
    await db.comment.update({ where: { id: comment.id }, data: { hiddenAt: new Date() } });
    const other = await user();
    expect(await createReport(db, other.id, { ...target, reason: "SPAM" })).toEqual({
      problem: "not_found",
    });
    const draft = await article(author.id, "DRAFT");
    expect(
      await createReport(db, reader.id, {
        targetType: "ARTICLE",
        targetId: draft.id,
        reason: "SPAM",
      }),
    ).toEqual({ problem: "not_found" });
    // A comment ID sent as an article target matches nothing.
    expect(
      await createReport(db, reader.id, {
        targetType: "ARTICLE",
        targetId: comment.id,
        reason: "SPAM",
      }),
    ).toEqual({ problem: "not_found" });
  });
});
