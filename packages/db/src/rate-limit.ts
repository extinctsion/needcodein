import type { PrismaClient } from "./generated/prisma/client";

/** How many requests `key` may make per window. */
export type RateLimitRule = { limit: number; windowSeconds: number };

export type RateLimitResult =
  | { ok: true; remaining: number }
  /** `retryAfterSeconds` is at least 1: when the current window ends. */
  | { ok: false; retryAfterSeconds: number };

/**
 * Counts one request against `key` and says whether it is within the limit.
 *
 * Fixed window, stored in the `RateLimit` table: the first request opens a window of
 * `windowSeconds`, and every request in it adds 1. One atomic upsert, so concurrent requests on
 * any number of servers are counted exactly. Times come from the database clock.
 * Requests over the limit still count, so hammering doesn't reopen the window early.
 */
export async function consumeRateLimit(
  db: PrismaClient,
  key: string,
  rule: RateLimitRule,
): Promise<RateLimitResult> {
  if (!Number.isInteger(rule.limit) || rule.limit < 1) throw new Error("limit must be ≥ 1");
  if (!Number.isInteger(rule.windowSeconds) || rule.windowSeconds < 1) {
    throw new Error("windowSeconds must be ≥ 1");
  }

  // In ON CONFLICT DO UPDATE, every "RateLimit".<column> reads the row as it was before the update.
  const rows = await db.$queryRaw<{ count: number; retryAfter: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "windowStart")
    VALUES (${key}, 1, now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN "RateLimit"."windowStart" <= now() - make_interval(secs => ${rule.windowSeconds})
        THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowStart" = CASE
        WHEN "RateLimit"."windowStart" <= now() - make_interval(secs => ${rule.windowSeconds})
        THEN now() ELSE "RateLimit"."windowStart" END
    RETURNING
      "count",
      CEIL(EXTRACT(EPOCH FROM (
        "windowStart" + make_interval(secs => ${rule.windowSeconds}) - now()
      )))::int AS "retryAfter"
  `;
  const row = rows[0];
  if (!row) throw new Error("rate limit upsert returned no row");

  if (row.count <= rule.limit) return { ok: true, remaining: rule.limit - row.count };
  return { ok: false, retryAfterSeconds: Math.max(1, row.retryAfter) };
}

/**
 * Deletes counters whose window ended more than `olderThanSeconds` ago (default: one day, longer
 * than any window we use). Returns how many rows were removed.
 */
export async function pruneRateLimits(
  db: PrismaClient,
  olderThanSeconds = 86_400,
): Promise<number> {
  return db.$executeRaw`
    DELETE FROM "RateLimit" WHERE "windowStart" < now() - make_interval(secs => ${olderThanSeconds})
  `;
}
