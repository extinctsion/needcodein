import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import {
  consumeRateLimit,
  getDb,
  pruneRateLimits,
  type PrismaClient,
  type RateLimitResult,
  type RateLimitRule,
} from "@needcode/db";
import { clientIp } from "@/lib/auth/request";

// Per-user and per-IP rate limits, counted in Postgres so they hold across every Netlify
// function instance. See docs/security.md for the policies and how to add one.

/** Limits per policy. Tune here; each policy is its own counter. */
export const RATE_LIMITS = {
  /** Starting Google sign-in, its callback and the dev login. Per IP. */
  auth: { limit: 30, windowSeconds: 10 * 60 },
  /** Live username checks while typing on the onboarding form. Per user. */
  usernameCheck: { limit: 60, windowSeconds: 60 },
  /** Saving a username. Per user. */
  usernameClaim: { limit: 10, windowSeconds: 10 * 60 },
  /** Posting or editing a comment. Per user. */
  comment: { limit: 10, windowSeconds: 60 },
  /** Like, Insightful, Save, comment likes. Per user. */
  reaction: { limit: 60, windowSeconds: 60 },
  /** Following or unfollowing a person or tag. Per user. */
  follow: { limit: 30, windowSeconds: 60 },
  /** Marking a learning-track topic complete or not. Per user. */
  progress: { limit: 60, windowSeconds: 60 },
  /** Reporting an article or comment. Per user. */
  report: { limit: 10, windowSeconds: 60 * 60 },
  /** Asking for a presigned upload URL. Per user. */
  upload: { limit: 30, windowSeconds: 60 * 60 },
  /** Editor autosave and "Save draft". Autosave runs at most every couple of seconds. Per user. */
  draftSave: { limit: 120, windowSeconds: 60 },
  /** Saves that propose new tags; each one lands in the admins' review queue. Per user. */
  tagProposal: { limit: 10, windowSeconds: 24 * 60 * 60 },
  /** Sending an article or an edit for review. Per user. */
  submit: { limit: 20, windowSeconds: 60 * 60 },
  /** Rendering the editor preview. Per user. */
  preview: { limit: 60, windowSeconds: 60 },
  /** POST /api/revalidate from the admin app. Per IP; generous, it mainly throttles secret guessing. */
  revalidate: { limit: 300, windowSeconds: 60 },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitPolicy = keyof typeof RATE_LIMITS;

/** Who is being counted: a signed-in user, or an IP address for signed-out requests. */
export type RateLimitSubject = { userId: string } | { ip: string | null };

/** Share of calls that also delete old counters, so the table stays small without a cron job. */
const PRUNE_PROBABILITY = 0.01;

type Env = Record<string, string | undefined>;

/**
 * The counter key. IP addresses are stored as an HMAC (keyed with SESSION_SECRET), never in the
 * clear; the table only needs to tell addresses apart.
 */
export function rateLimitKey(
  policy: RateLimitPolicy,
  subject: RateLimitSubject,
  env: Env = process.env,
): string {
  if ("userId" in subject) return `${policy}:user:${subject.userId}`;
  const ip = subject.ip?.trim() || "unknown";
  const hashed = createHmac("sha256", env.SESSION_SECRET ?? "")
    .update(ip)
    .digest("base64url");
  return `${policy}:ip:${hashed.slice(0, 32)}`;
}

/**
 * Counts one request for `policy` and says whether it may go ahead.
 * If the database fails, the request is allowed (and the error logged): a limiter outage
 * shouldn't take the site down with it.
 */
export async function checkRateLimit(
  policy: RateLimitPolicy,
  subject: RateLimitSubject,
  db: PrismaClient = getDb(),
): Promise<RateLimitResult> {
  const rule = RATE_LIMITS[policy];
  try {
    const result = await consumeRateLimit(db, rateLimitKey(policy, subject), rule);
    if (Math.random() < PRUNE_PROBABILITY) await pruneRateLimits(db);
    return result;
  } catch (error) {
    console.error(`Rate limiter unavailable (${policy}), allowing the request:`, error);
    return { ok: true, remaining: rule.limit };
  }
}

/** "Try again in 3 minutes." */
export function retryMessage(retryAfterSeconds: number): string {
  if (retryAfterSeconds < 60) {
    return `Too many requests. Try again in ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"}.`;
  }
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return `Too many requests. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

/**
 * 429 with `Retry-After` (seconds). JSON by default: `{ error: "rate_limited", message, retryAfter }`.
 * `"html"` gives a small page instead, for routes the browser navigates to (sign-in).
 */
export function tooManyRequests(
  retryAfterSeconds: number,
  format: "json" | "html" = "json",
): NextResponse {
  const headers = { "retry-after": String(retryAfterSeconds), "cache-control": "no-store" };
  const message = retryMessage(retryAfterSeconds);
  if (format === "html") {
    // No user input in here: the message is built from a number.
    const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Too many requests · needcode</title><main style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5"><h1>Slow down a little</h1><p>${message}</p><p><a href="/">Back to needcode</a></p></main></html>`;
    return new NextResponse(page, {
      status: 429,
      headers: { ...headers, "content-type": "text/html; charset=utf-8" },
    });
  }
  return NextResponse.json(
    { error: "rate_limited", message, retryAfter: retryAfterSeconds },
    { status: 429, headers },
  );
}

/**
 * For route handlers: counts the request and returns a 429 response when over the limit, or
 * `null` to carry on. Counts per user when `userId` is given, otherwise per client IP.
 *
 *     const limited = await rateLimitRequest(request, "comment", { userId: user.id });
 *     if (limited) return limited;
 */
export async function rateLimitRequest(
  request: Request,
  policy: RateLimitPolicy,
  options: { userId?: string; format?: "json" | "html"; db?: PrismaClient } = {},
): Promise<NextResponse | null> {
  const subject = options.userId ? { userId: options.userId } : { ip: clientIp(request.headers) };
  const result = await checkRateLimit(policy, subject, options.db);
  return result.ok ? null : tooManyRequests(result.retryAfterSeconds, options.format);
}
