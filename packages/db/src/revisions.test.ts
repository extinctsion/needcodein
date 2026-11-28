// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "./client";
import type { PrismaClient } from "./generated/prisma/client";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("ArticleRevision", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  async function publishedArticle(name: string) {
    const author = await db.user.create({
      data: { email: `${run}-${name}@example.com`, username: `r${run}-${name}`.toLowerCase() },
    });
    return db.article.create({
      data: {
        authorId: author.id,
        slug: `article-${name}`,
        title: "Live title",
        bodyMarkdown: "Live body",
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });
  }

  it("starts as a draft", async () => {
    const article = await publishedArticle("default");
    const revision = await db.articleRevision.create({
      data: { articleId: article.id, title: "t", bodyMarkdown: "b" },
    });
    expect(revision.status).toBe("DRAFT");
    expect(revision.submittedAt).toBeNull();
    expect(revision.updatedAt).toBeInstanceOf(Date);
  });

  it("allows only one open revision per article", async () => {
    const article = await publishedArticle("one-open");
    await db.articleRevision.create({
      data: { articleId: article.id, title: "t", bodyMarkdown: "b", status: "DRAFT" },
    });
    for (const status of ["DRAFT", "PENDING", "CHANGES_REQUESTED"] as const) {
      await expect(
        db.articleRevision.create({
          data: { articleId: article.id, title: "t", bodyMarkdown: "b", status },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    }
  });

  it("keeps any number of closed revisions", async () => {
    const article = await publishedArticle("closed");
    for (const status of ["APPROVED", "APPROVED", "REJECTED", "REJECTED"] as const) {
      await db.articleRevision.create({
        data: { articleId: article.id, title: "t", bodyMarkdown: "b", status },
      });
    }
    // And a new open one alongside them.
    await db.articleRevision.create({
      data: { articleId: article.id, title: "t", bodyMarkdown: "b", status: "PENDING" },
    });
    expect(await db.articleRevision.count({ where: { articleId: article.id } })).toBe(5);
  });
});
