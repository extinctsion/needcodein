// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteAccount } from "./delete-account";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("deleteAccount", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it("removes personal data and keeps published content", async () => {
    const user = await db.user.create({
      data: {
        email: `del-${run}@example.com`,
        googleSub: `sub-${run}`,
        username: `del-${run}`,
        name: "Ada",
        avatarUrl: "https://example.com/a.png",
        bio: "Bio",
        location: "Pune",
        websiteUrl: "https://example.com",
        githubUrl: "https://github.com/ada",
        linkedinUrl: "https://www.linkedin.com/in/ada",
        role: "REVIEWER",
        themePreference: "DARK",
      },
    });
    const other = await db.user.create({
      data: { email: `other-${run}@example.com`, username: `other-${run}` },
    });
    const live = await db.article.create({
      data: {
        authorId: user.id,
        slug: `live-${run}`,
        title: "Live",
        bodyMarkdown: "Body.",
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });
    const draft = await db.article.create({
      data: { authorId: user.id, slug: `draft-${run}`, title: "Draft", bodyMarkdown: "Body." },
    });
    await db.articleRevision.create({
      data: { articleId: live.id, title: "Edit", bodyMarkdown: "New.", status: "PENDING" },
    });
    const comment = await db.comment.create({
      data: { articleId: live.id, authorId: user.id, body: "Nice" },
    });
    await db.session.create({
      data: { id: `s-${run}`, userId: user.id, expiresAt: new Date(Date.now() + 60_000) },
    });
    await db.follow.createMany({
      data: [
        { followerId: user.id, followingId: other.id },
        { followerId: other.id, followingId: user.id },
      ],
    });
    await db.bookmark.create({ data: { userId: user.id, articleId: live.id } });
    await db.notification.create({ data: { userId: user.id, type: "NEW_FOLLOWER", payload: {} } });

    await deleteAccount(db, user.id);

    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after).toMatchObject({
      email: null,
      googleSub: null,
      name: null,
      avatarUrl: null,
      bio: null,
      location: null,
      websiteUrl: null,
      githubUrl: null,
      linkedinUrl: null,
      role: "USER",
      themePreference: "SYSTEM",
      username: `del-${run}`, // reserved
    });
    expect(after.deletedAt).toBeInstanceOf(Date);

    const where = { userId: user.id };
    expect(await db.session.count({ where })).toBe(0);
    expect(await db.bookmark.count({ where })).toBe(0);
    expect(await db.notification.count({ where })).toBe(0);
    expect(
      await db.follow.count({ where: { OR: [{ followerId: user.id }, { followingId: user.id }] } }),
    ).toBe(0);
    expect(await db.articleRevision.count({ where: { articleId: live.id } })).toBe(0);

    expect((await db.article.findUniqueOrThrow({ where: { id: live.id } })).status).toBe(
      "PUBLISHED",
    );
    expect((await db.article.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe(
      "ARCHIVED",
    );
    expect(await db.comment.findUnique({ where: { id: comment.id } })).not.toBeNull();
  });
});
