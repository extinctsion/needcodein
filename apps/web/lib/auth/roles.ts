import type { Role } from "@needcode/db/enums";
import type { SessionUser } from "./session";

// Authorization rules shared by server components, server actions and route handlers.
// Every check runs on the server: hiding a button is never the protection.

/** Roles are ordered: an ADMIN can do everything a REVIEWER can, and a REVIEWER everything a USER can. */
export const ROLE_RANK: Record<Role, number> = { USER: 0, REVIEWER: 1, ADMIN: 2 };

export function hasRole(
  user: Pick<SessionUser, "role"> | null | undefined,
  minimum: Role,
): boolean {
  return !!user && ROLE_RANK[user.role] >= ROLE_RANK[minimum];
}

/**
 * - `unauthenticated` (401): signed out.
 * - `forbidden` (403): role too low.
 * - `username_required` (403): signed in, but onboarding (choosing a username) isn't done.
 */
export type AuthErrorCode = "unauthenticated" | "forbidden" | "username_required";

const AUTH_ERROR_MESSAGES: Record<AuthErrorCode, string> = {
  unauthenticated: "Sign in to continue.",
  forbidden: "You don't have permission to do that.",
  username_required: "Choose a username to continue.",
};

/** Thrown by `requireUser()`, `requireRole()` and `requireOnboardedUser()`. `status` is 401 or 403. */
export class AuthError extends Error {
  readonly status: 401 | 403;

  constructor(readonly code: AuthErrorCode) {
    super(AUTH_ERROR_MESSAGES[code]);
    this.name = "AuthError";
    this.status = code === "unauthenticated" ? 401 : 403;
  }
}

/** Returns the user, or throws 401 when signed out. */
export function assertUser(user: SessionUser | null): SessionUser {
  if (!user) throw new AuthError("unauthenticated");
  return user;
}

/** Returns the user, or throws 401 when signed out and 403 when their role is too low. */
export function assertRole(user: SessionUser | null, minimum: Role): SessionUser {
  const signedIn = assertUser(user);
  if (!hasRole(signedIn, minimum)) throw new AuthError("forbidden");
  return signedIn;
}

/** A signed-in user who has finished onboarding, so `username` is set. */
export type OnboardedUser = SessionUser & { username: string };

/** Returns the user, or throws 401 when signed out and 403 when they have no username yet. */
export function assertOnboarded(user: SessionUser | null): OnboardedUser {
  const signedIn = assertUser(user);
  if (!signedIn.username) throw new AuthError("username_required");
  return signedIn as OnboardedUser;
}

/** JSON body for a 401/403 response. */
export function authErrorResponse(error: AuthError): Response {
  return Response.json(
    { error: error.code, message: error.message },
    { status: error.status, headers: { "cache-control": "no-store" } },
  );
}

/**
 * Wraps a route handler so `requireUser()`/`requireRole()` failures become 401/403 JSON responses.
 *
 *     export const POST = withAuthErrors(async (request) => {
 *       const user = await requireUser();
 *       ...
 *     });
 */
export function withAuthErrors<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      if (error instanceof AuthError) return authErrorResponse(error);
      throw error;
    }
  };
}

export type ActionResult<T> =
  { ok: true; data: T } | { ok: false; error: AuthErrorCode; status: 401 | 403 };

/**
 * Runs a server action body and turns auth failures into a typed result the form can show,
 * instead of an opaque server error.
 *
 *     export async function saveDraft(form: FormData) {
 *       "use server";
 *       return protectAction(async () => {
 *         const user = await requireUser();
 *         ...
 *       });
 *     }
 */
export async function protectAction<T>(body: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await body() };
  } catch (error) {
    if (error instanceof AuthError) return { ok: false, error: error.code, status: error.status };
    throw error;
  }
}
