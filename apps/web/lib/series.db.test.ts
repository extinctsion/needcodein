// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addToSeries,
  createSeries,
  deleteSeries,
  moveInSeries,
  removeFromSeries,
  SeriesError,
} from "./series";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("series", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);
  let n = 0;

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  const user = () =>
    db.user.create({ data: { email: `se${run}-${++n}@example.com`, username: `se${run}-${n}` } });
  const article = (authorId: string, status: "PUBLISHED" | "DRAFT" = "PUBLISHED") =>
    db.article.create({
      data: { authorId, status, title: `Part ${++n}`, slug: `part-${run}-${n}`, bodyMarkdown: "x" },
    });
  const order = async (seriesId: string) =>
    (
      await db.article.findMany({
        where: { seriesId },
        orderBy: { seriesPosition: "asc" },
        select: { id: true },
      })
    ).map((a) => a.id);

  it("adds parts in order, moves them and removes them", async () => {
    const me = await user();
    const [a, b, c] = [await article(me.id), await article(me.id), await article(me.id)];
    const { seriesId } = await createSeries(db, me.id, "  Chat   app ");
    expect((await db.series.findUniqueOrThrow({ where: { id: seriesId } })).title).toBe("Chat app");
    for (const part of [a, b, c]) await addToSeries(db, me.id, seriesId, part.id);
    expect(await order(seriesId)).toEqual([a.id, b.id, c.id]);

    await moveInSeries(db, me.id, c.id, -1);
    expect(await order(seriesId)).toEqual([a.id, c.id, b.id]);
    await moveInSeries(db, me.id, a.id, -1); // already first: nothing changes
    expect(await order(seriesId)).toEqual([a.id, c.id, b.id]);

    await removeFromSeries(db, me.id, c.id);
    expect(await order(seriesId)).toEqual([a.id, b.id]);
    await deleteSeries(db, me.id, seriesId);
    expect(await db.article.count({ where: { id: { in: [a.id, b.id] }, seriesId: null } })).toBe(2);
  });

  it("refuses other people's series and articles, drafts and double membership", async () => {
    const [me, them] = [await user(), await user()];
    const { seriesId } = await createSeries(db, me.id, "Mine");
    const theirs = await article(them.id);
    const draft = await article(me.id, "DRAFT");
    const mine = await article(me.id);
    await expect(addToSeries(db, me.id, seriesId, theirs.id)).rejects.toBeInstanceOf(SeriesError);
    await expect(addToSeries(db, me.id, seriesId, draft.id)).rejects.toBeInstanceOf(SeriesError);
    await expect(addToSeries(db, them.id, seriesId, mine.id)).rejects.toBeInstanceOf(SeriesError);
    await addToSeries(db, me.id, seriesId, mine.id);
    const other = await createSeries(db, me.id, "Other");
    await expect(addToSeries(db, me.id, other.seriesId, mine.id)).rejects.toBeInstanceOf(
      SeriesError,
    );
    await expect(removeFromSeries(db, them.id, mine.id)).rejects.toBeInstanceOf(SeriesError);
    await expect(createSeries(db, me.id, "   ")).rejects.toBeInstanceOf(SeriesError);
  });
});
