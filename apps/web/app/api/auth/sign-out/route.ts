import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import { cookieOptions, sessionCookieName } from "@/lib/auth/cookies";
import { isSameOriginRequest } from "@/lib/auth/request";
import {
  invalidateSessionToken,
  invalidateUserSessions,
  validateSessionToken,
} from "@/lib/auth/session";
import { routes } from "@/lib/routes";

/**
 * Signs out. A form POST with `scope=all` signs out of every device.
 * POST only, with an origin check, so another site can't sign people out.
 */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return new NextResponse("Cross-site request refused", { status: 403 });
  }

  const db = getDb();
  const token = request.cookies.get(sessionCookieName())?.value;
  const form = await request.formData().catch(() => null);

  if (form?.get("scope") === "all") {
    const session = await validateSessionToken(db, token);
    if (session) await invalidateUserSessions(db, session.user.id);
  }
  await invalidateSessionToken(db, token);

  const response = NextResponse.redirect(new URL(routes.home, request.url), 303);
  // Same attributes as when set: `__Host-` cookies are only cleared by a Secure Set-Cookie.
  response.cookies.set(sessionCookieName(), "", cookieOptions(0));
  response.headers.set("cache-control", "no-store");
  return response;
}
