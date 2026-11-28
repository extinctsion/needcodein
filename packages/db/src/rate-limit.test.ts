// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database
// (CI's database job sets it). Keys are unique per run, so runs never collide.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "./client";
import type { PrismaClient } from "./generated/prisma/client";
import { consumeRateLimit, pruneRateLimits } from "./rate-limit";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("consumeRateLimit", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);
  const key = (name: string) => `test-${run}:${name}`;

  beforeAll(() => {
    db = createPrismaClient(url);
  });

  afterAll(async () => {
    await db.rateLimit.deleteMany({ where: { key: { startsWith: `test-${run}:` } } });
    await db.$disconnect();
  });

  it("allows up to the limit, then refuses with the time left in the window", async () => {
    const rule = { limit: 3, windowSeconds: 60 };
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consumeRateLimit(db, key("basic"), rule));

    expect(results.slice(0, 3)).toEqual([
      { ok: true, remaining: 2 },
      { ok: true, remaining: 1 },
      { ok: true, remaining: 0 },
    ]);
    expect(results[3]).toMatchObject({ ok: false });
    const refused = results[3] as { retryAfterSeconds: number };
    expect(refused.retryAfterSeconds).toBeGreaterThanOrEqual(59);
    expect(refused.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("keeps keys separate", async () => {
    const rule = { limit: 1, windowSeconds: 60 };
    expect((await consumeRateLimit(db, key("a"), rule)).ok).toBe(true);
    expect((await consumeRateLimit(db, key("b"), rule)).ok).toBe(true);
    expect((await consumeRateLimit(db, key("a"), rule)).ok).toBe(false);
  });

  it("counts concurrent requests exactly", async () => {
    const rule = { limit: 10, windowSeconds: 60 };
    const results = await Promise.all(
      Array.from({ length: 25 }, () => consumeRateLimit(db, key("burst"), rule)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    const row = await db.rateLimit.findUnique({ where: { key: key("burst") } });
    expect(row?.count).toBe(25);
  });

  it("starts a new window once the old one has ended", async () => {
    const rule = { limit: 1, windowSeconds: 60 };
    await consumeRateLimit(db, key("expired"), rule);
    expect((await consumeRateLimit(db, key("expired"), rule)).ok).toBe(false);

    await db.rateLimit.update({
      where: { key: key("expired") },
      data: { windowStart: new Date(Date.now() - 61_000) },
    });
    expect(await consumeRateLimit(db, key("expired"), rule)).toEqual({ ok: true, remaining: 0 });
  });

  it("rejects invalid rules", async () => {
    await expect(
      consumeRateLimit(db, key("bad"), { limit: 0, windowSeconds: 60 }),
    ).rejects.toThrow();
    await expect(
      consumeRateLimit(db, key("bad"), { limit: 1, windowSeconds: 0.5 }),
    ).rejects.toThrow();
  });

  it("prunes old counters only", async () => {
    await consumeRateLimit(db, key("old"), { limit: 5, windowSeconds: 60 });
    await consumeRateLimit(db, key("fresh"), { limit: 5, windowSeconds: 60 });
    await db.rateLimit.update({
      where: { key: key("old") },
      data: { windowStart: new Date(Date.now() - 2 * 86_400_000) },
    });

    expect(await pruneRateLimits(db)).toBeGreaterThanOrEqual(1);
    expect(await db.rateLimit.findUnique({ where: { key: key("old") } })).toBeNull();
    expect(await db.rateLimit.findUnique({ where: { key: key("fresh") } })).not.toBeNull();
  });
});
