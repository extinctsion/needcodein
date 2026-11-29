// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type ArticleStatus, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createComment,
  deleteComment,
  editComment,
  getCommentThread,
  setCommentLike,
} from "./comments";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("comments", () => {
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
    const username = `c${run}-${++n}`;
    return db.user.create({ data: { email: `${username}@example.com`, username, name: username } });
  }
  async function article(status: ArticleStatus = "PUBLISHED") {
    const author = await user();
    return db.article.create({
      data: {
        authorId: author.id,
        slug: `a-${++n}`,
        title: "T",
        bodyMarkdown: "Body",
        status,
        publishedAt: status === "PUBLISHED" ? new Date() : null,
      },
    });
  }
  const only = async (articleId: string, viewer: string | null = null) =>
    (await getCommentThread(db, articleId, viewer))!;

  it("threads replies one level deep, and neutralises XSS", async () => {
    const a = await article();
    const [ada, bo] = [await user(), await user()];
    expect(
      await createComment(db, ada.id, a.id, { body: "<script>alert(1)</script> **hi**" }),
    ).toBeNull();
    const [top] = (await only(a.id)).comments;
    expect(await createComment(db, bo.id, a.id, { body: "reply", parentId: top!.id })).toBeNull();
    const reply = (await only(a.id)).comments[0]!.replies[0]!;
    // A reply to a reply is refused: one level only.
    expect(await createComment(db, ada.id, a.id, { body: "x", parentId: reply.id })).toBe(
      "bad_parent",
    );

    const thread = await only(a.id, ada.id);
    expect(thread.count).toBe(2);
    expect(thread.comments[0]!.html).toBe(
      "<p>&#x3C;script>alert(1)&#x3C;/script> <strong>hi</strong></p>",
    );
    expect(thread.comments[0]!.mine).toBe(true);
    expect(thread.comments[0]!.body).toContain("<script>");
    expect(thread.comments[0]!.replies[0]!.body).toBeNull(); // not mine: no source
  });

  it("keeps replies readable when the parent is deleted, and drops lone deleted comments", async () => {
    const a = await article();
    const [ada, bo] = [await user(), await user()];
    await createComment(db, ada.id, a.id, { body: "parent" });
    await createComment(db, ada.id, a.id, { body: "lonely" });
    const [parent, lonely] = (await only(a.id)).comments;
    await createComment(db, bo.id, a.id, { body: "still here", parentId: parent!.id });

    expect(await deleteComment(db, bo.id, parent!.id)).toEqual({ problem: "not_yours" });
    expect(await deleteComment(db, ada.id, parent!.id)).toEqual({ articleId: a.id });
    expect(await deleteComment(db, ada.id, parent!.id)).toEqual({ articleId: a.id }); // repeat ok
    await deleteComment(db, ada.id, lonely!.id);

    const thread = await only(a.id);
    expect(thread.comments).toHaveLength(1);
    expect(thread.comments[0]).toMatchObject({ state: "deleted", author: null, html: null });
    expect(thread.comments[0]!.replies[0]!.html).toBe("<p>still here</p>");
    expect(thread.count).toBe(1);
    expect(await editComment(db, ada.id, parent!.id, "back")).toEqual({ problem: "not_editable" });
  });

  it("shows hidden comments as hidden, and they can't be liked, edited or replied to", async () => {
    const a = await article();
    const ada = await user();
    await createComment(db, ada.id, a.id, { body: "rude" });
    const [c] = (await only(a.id)).comments;
    await db.comment.update({ where: { id: c!.id }, data: { hiddenAt: new Date() } });

    expect((await only(a.id, ada.id)).comments[0]).toMatchObject({
      state: "hidden",
      html: null,
      body: null,
    });
    expect(await setCommentLike(db, ada.id, c!.id, true)).toEqual({ problem: "not_found" });
    expect(await editComment(db, ada.id, c!.id, "nicer")).toEqual({ problem: "not_editable" });
    expect(await createComment(db, ada.id, a.id, { body: "x", parentId: c!.id })).toBe(
      "bad_parent",
    );
  });

  it("edits, counts likes once per user and validates bodies", async () => {
    const a = await article();
    const [ada, bo] = [await user(), await user()];
    await createComment(db, ada.id, a.id, { body: "first" });
    const [c] = (await only(a.id)).comments;

    await Promise.all([1, 2, 3].map(() => setCommentLike(db, bo.id, c!.id, true)));
    await setCommentLike(db, ada.id, c!.id, true);
    await setCommentLike(db, ada.id, c!.id, false);
    expect(await editComment(db, ada.id, c!.id, "  second ")).toEqual({ articleId: a.id });

    const view = (await only(a.id, bo.id)).comments[0]!;
    expect(view).toMatchObject({ likes: 1, liked: true, html: "<p>second</p>" });
    expect(view.editedAt).not.toBeNull();
    expect(await createComment(db, ada.id, a.id, { body: "   " })).toBe("empty");
    expect(await createComment(db, ada.id, a.id, { body: "x".repeat(5001) })).toBe("too_long");
  });

  it("refuses unpublished articles", async () => {
    const draft = await article("DRAFT");
    const ada = await user();
    expect(await getCommentThread(db, draft.id, null)).toBeNull();
    expect(await createComment(db, ada.id, draft.id, { body: "x" })).toBe("not_found");
  });
});
