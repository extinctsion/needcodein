import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getDb } from "@needcode/db";
import { sessionCookieName } from "./cookies";
import { validateSessionToken, type ValidSession } from "./session";

/**
 * The current web session from the request cookie, or null when signed out.
 * Reads cookies, so call it inside a `<Suspense>` boundary (Cache Components).
 * Role checks and `requireUser()` build on this in #11.
 */
export async function getCurrentSession(): Promise<ValidSession | null> {
  const token = (await cookies()).get(sessionCookieName())?.value;
  if (!token) return null;
  // Expiry checks read the clock, so this must run at request time, never in a prerender.
  await connection();
  return validateSessionToken(getDb(), token);
}
