import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getDb, type Role } from "@needcode/db";
import { onboardingPath, routes } from "@/lib/routes";
import { safeNextPath, sessionCookieName } from "./cookies";
import { assertOnboarded, assertRole, assertUser, type OnboardedUser } from "./roles";
import { validateSessionToken, type SessionUser, type ValidSession } from "./session";

// The data access layer for "who is this?". Server components, server actions and route
// handlers all go through these. They read cookies, so in pages call them inside <Suspense>.

/**
 * The current web session, or null when signed out. Banned and deleted users count as signed out.
 * Cached per request, so the header and the page share one database lookup.
 */
export const getCurrentSession = cache(async (): Promise<ValidSession | null> => {
  const token = (await cookies()).get(sessionCookieName())?.value;
  if (!token) return null;
  // Expiry checks read the clock, so this must run at request time, never in a prerender.
  await connection();
  return validateSessionToken(getDb(), token);
});

/** The signed-in user, or null. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  return (await getCurrentSession())?.user ?? null;
}

/**
 * The signed-in user, or throws `AuthError` (401). For server actions and route handlers:
 * wrap them with `protectAction()` / `withAuthErrors()` from `./roles`.
 */
export async function requireUser(): Promise<SessionUser> {
  return assertUser(await getCurrentUser());
}

/** The signed-in user with at least `minimum` role, or throws `AuthError` (401 or 403). */
export async function requireRole(minimum: Role): Promise<SessionUser> {
  return assertRole(await getCurrentUser(), minimum);
}

/** For pages: the signed-in user, or a redirect to sign-in that comes back to `returnTo`. */
export async function requireUserOrRedirect(returnTo: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`${routes.signIn}?next=${encodeURIComponent(safeNextPath(returnTo))}`);
  return user;
}

/**
 * The signed-in user with a username, or throws `AuthError` (401, or 403 `username_required`).
 * For server actions and route handlers that create content: writing, commenting, reacting.
 */
export async function requireOnboardedUser(): Promise<OnboardedUser> {
  return assertOnboarded(await getCurrentUser());
}

/**
 * For pages that need a username (the editor): signed-out visitors go to sign-in and new users
 * to onboarding, both coming back to `returnTo`.
 */
export async function requireOnboardedUserOrRedirect(returnTo: string): Promise<OnboardedUser> {
  const user = await requireUserOrRedirect(returnTo);
  if (!user.username) redirect(onboardingPath(safeNextPath(returnTo)));
  return user as OnboardedUser;
}
