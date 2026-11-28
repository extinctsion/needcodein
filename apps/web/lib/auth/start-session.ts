import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_MAX_AGE_SECONDS, cookieOptions, sessionCookieName } from "./cookies";
import { clientIp } from "./request";
import { createSession, type SessionDb } from "./session";

/** Creates a session for `userId` and returns a 303 to `path` that sets the session cookie. */
export async function redirectWithNewSession(
  db: SessionDb,
  request: NextRequest,
  userId: string,
  path: string,
): Promise<NextResponse> {
  const { token } = await createSession(db, userId, {
    userAgent: request.headers.get("user-agent"),
    ip: clientIp(request.headers),
  });
  const response = NextResponse.redirect(new URL(path, request.url), 303);
  response.cookies.set(sessionCookieName(), token, cookieOptions(SESSION_MAX_AGE_SECONDS));
  response.headers.set("cache-control", "no-store");
  return response;
}
