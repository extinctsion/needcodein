// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "./client";
import type { PrismaClient } from "./generated/prisma/client";
import { createNotification, notifyFollowersOfNewArticle } from "./notifications";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("createNotification", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it("creates the notification, but never for the recipient's own action", async () => {
    const user = await db.user.create({ data: { email: `n${run}@example.com` } });
    const payload = { actorId: "someone-else" };

    expect(await createNotification(db, { userId: user.id, type: "NEW_FOLLOWER", payload })).toBe(
      true,
    );
    expect(
      await createNotification(db, {
        userId: user.id,
        type: "NEW_FOLLOWER",
        payload,
        actorId: user.id,
      }),
    ).toBe(false);

    const rows = await db.notification.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "NEW_FOLLOWER", payload, readAt: null });
  });

  it("notifies the author's active followers in one batch", async () => {
    const mk = (tag: string, extra = {}) =>
      db.user.create({ data: { email: `nf${run}-${tag}@example.com`, ...extra } });
    const author = await mk("author");
    const [fan, gone, quiet] = [
      await mk("fan"),
      await mk("gone", { deletedAt: new Date() }),
      await mk("quiet"),
    ];
    await db.follow.createMany({
      data: [fan, gone].map((u) => ({ followerId: u.id, followingId: author.id })),
    });
    const article = { articleId: `a-${run}`, articleTitle: "Design Twitter", authorId: author.id };

    expect(await notifyFollowersOfNewArticle(db, article)).toBe(1);
    const rows = await db.notification.findMany({
      where: { userId: { in: [fan.id, gone.id, quiet.id] } },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: fan.id,
      type: "FOLLOWED_AUTHOR_POSTED",
      payload: { articleId: article.articleId, articleTitle: "Design Twitter", actorId: author.id },
    });
  });
});
