// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@needcode/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isTopicComplete, setTopicComplete, trackProgress } from "./progress";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("track progress", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it("marks topics complete idempotently and counts them per track", async () => {
    const me = await db.user.create({ data: { email: `tp${run}@example.com` } });
    const track = await db.track.create({
      data: { slug: `tp-${run}`, title: "Track", position: 9000, publishedAt: new Date() },
    });
    const topic = (slug: string, position: number) =>
      db.topic.create({ data: { trackId: track.id, slug, title: slug, position } });
    const [a, b] = [await topic("a", 0), await topic("b", 1)];

    expect(await setTopicComplete(db, me.id, a.id, true)).toBe(true);
    expect(await setTopicComplete(db, me.id, a.id, true)).toBe(true);
    expect(await isTopicComplete(db, me.id, a.id)).toBe(true);
    expect(await isTopicComplete(db, me.id, b.id)).toBe(false);
    expect(await trackProgress(db, me.id, track.id)).toEqual([
      { title: "Track", href: `/tp-${run}`, done: 1, total: 2 },
    ]);

    expect(await setTopicComplete(db, me.id, a.id, false)).toBe(true);
    expect(await setTopicComplete(db, me.id, a.id, false)).toBe(true);
    expect((await trackProgress(db, me.id, track.id))[0]?.done).toBe(0);
    expect(await setTopicComplete(db, me.id, "nope", true)).toBe(false);
  });
});
