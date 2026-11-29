// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type ArticleStatus, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getReactionState, setReaction } from "./reactions";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("reactions", () => {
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

  it("counts each kind once per user, and shows the reader's own", async () => {
    const a = await article();
    const [ada, bo] = [await user(), await user()];
    await setReaction(db, ada.id, a.id, "LIKE", true);
    await setReaction(db, ada.id, a.id, "LIKE", true); // repeated: still one
    await setReaction(db, ada.id, a.id, "SAVE", true);
    await setReaction(db, bo.id, a.id, "LIKE", true);
    await setReaction(db, bo.id, a.id, "INSIGHTFUL", true);

    expect(await getReactionState(db, a.id, ada.id)).toEqual({
      counts: { LIKE: 2, INSIGHTFUL: 1, SAVE: 1 },
      mine: { LIKE: true, INSIGHTFUL: false, SAVE: true },
    });
    expect((await getReactionState(db, a.id, null))?.mine).toEqual({
      LIKE: false,
      INSIGHTFUL: false,
      SAVE: false,
    });
  });

  it("turns off idempotently, and concurrent requests don't error or double count", async () => {
    const a = await article();
    const ada = await user();
    await Promise.all([1, 2, 3].map(() => setReaction(db, ada.id, a.id, "SAVE", true)));
    expect((await getReactionState(db, a.id, ada.id))?.counts.SAVE).toBe(1);

    await setReaction(db, ada.id, a.id, "SAVE", false);
    const off = await setReaction(db, ada.id, a.id, "SAVE", false);
    expect(off?.counts.SAVE).toBe(0);
    expect(off?.mine.SAVE).toBe(false);
  });

  it("refuses unpublished and unknown articles", async () => {
    const draft = await article("DRAFT");
    const ada = await user();
    expect(await setReaction(db, ada.id, draft.id, "LIKE", true)).toBeNull();
    expect(await getReactionState(db, draft.id, null)).toBeNull();
    expect(await getReactionState(db, "missing", null)).toBeNull();
    expect(await db.reaction.count({ where: { articleId: draft.id } })).toBe(0);
  });
});
