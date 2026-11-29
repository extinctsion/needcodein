// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createNotification, createPrismaClient, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createComment, getCommentThread } from "@/lib/articles/comments";
import { listNotifications, markNotificationsRead, unreadNotificationCount } from "./notifications";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("notifications", () => {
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
    const username = `n${run}-${++n}`;
    return db.user.create({
      data: { email: `${username}@example.com`, username, name: `Name ${n}` },
    });
  }
  async function article(authorId: string, status: "PUBLISHED" | "DRAFT" = "PUBLISHED") {
    return db.article.create({
      data: {
        authorId,
        slug: `a-${++n}`,
        title: "Design <b>Twitter</b>",
        bodyMarkdown: "Body",
        status,
        publishedAt: status === "PUBLISHED" ? new Date() : null,
      },
    });
  }
  const types = async (userId: string) =>
    (await db.notification.findMany({ where: { userId } })).map((row) => row.type);

  it("tells the article author about comments and the parent author about replies, once each", async () => {
    const [author, ada, bo] = [await user(), await user(), await user()];
    const a = await article(author.id);

    await createComment(db, author.id, a.id, { body: "my own comment" });
    expect(await types(author.id)).toEqual([]); // never for your own action

    await createComment(db, ada.id, a.id, { body: "nice" });
    const [, adaComment] = (await getCommentThread(db, a.id, null))!.comments;
    await createComment(db, bo.id, a.id, { body: "agreed", parentId: adaComment!.id });
    expect(await types(ada.id)).toEqual(["COMMENT_REPLY"]);
    expect((await types(author.id)).sort()).toEqual(["ARTICLE_COMMENT", "ARTICLE_COMMENT"]);

    // A reply to the author's own comment is one reply notification, not two.
    const [authorComment] = (await getCommentThread(db, a.id, null))!.comments;
    await createComment(db, ada.id, a.id, { body: "re", parentId: authorComment!.id });
    expect(await types(author.id)).toHaveLength(3);
    expect(await types(author.id)).toContain("COMMENT_REPLY");

    const [latest] = await listNotifications(db, { id: author.id, username: author.username! });
    expect(latest).toMatchObject({
      text: `${ada.name} replied to your comment on “Design <b>Twitter</b>”.`,
      href: `/@${author.username}/${a.slug}#comments`,
      read: false,
    });
  });

  it("links only to pages the recipient can open", async () => {
    const author = await user();
    const draft = await article(author.id, "DRAFT");
    const ref = { articleId: draft.id, articleTitle: draft.title, revisionId: null };
    await createNotification(db, {
      userId: author.id,
      type: "ARTICLE_CHANGES_REQUESTED",
      payload: ref,
    });
    await createNotification(db, {
      userId: author.id,
      type: "ARTICLE_FEATURED",
      payload: { ...ref, topicId: "t", topicTitle: "Twitter" },
    });

    const [featured, changes] = await listNotifications(db, {
      id: author.id,
      username: author.username!,
    });
    expect(changes!.href).toBe(`/write/${draft.id}`);
    expect(featured!.href).toBeNull(); // not published: no link to a 404
  });

  it("marks one or all read, and only the owner's", async () => {
    const [ada, bo] = [await user(), await user()];
    for (const userId of [ada.id, ada.id, bo.id]) {
      await createNotification(db, { userId, type: "NEW_FOLLOWER", payload: { actorId: "x" } });
    }
    const [first] = await db.notification.findMany({ where: { userId: ada.id } });
    const [bosOwn] = await db.notification.findMany({ where: { userId: bo.id } });

    await markNotificationsRead(db, ada.id, bosOwn!.id); // someone else's: no effect
    expect(await unreadNotificationCount(db, bo.id)).toBe(1);

    await markNotificationsRead(db, ada.id, first!.id);
    expect(await unreadNotificationCount(db, ada.id)).toBe(1);
    await markNotificationsRead(db, ada.id);
    expect(await unreadNotificationCount(db, ada.id)).toBe(0);
    expect(await unreadNotificationCount(db, bo.id)).toBe(1);
  });
});
