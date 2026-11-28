import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import {
  SESSION_MAX_AGE_SECONDS,
  cookieOptions,
  decodeOAuthState,
  oauthCookieName,
  sessionCookieName,
} from "@/lib/auth/cookies";
import { exchangeCode, googleConfig } from "@/lib/auth/google";
import { googleKeyResolver, verifyGoogleIdToken } from "@/lib/auth/id-token";
import { clientIp } from "@/lib/auth/request";
import { createSession } from "@/lib/auth/session";
import { safeEqual } from "@/lib/auth/tokens";
import { upsertGoogleUser } from "@/lib/auth/users";
import { routes } from "@/lib/routes";

type SignInError = "cancelled" | "expired" | "failed" | "banned" | "email_conflict" | "unavailable";

function redirectTo(request: NextRequest, path: string) {
  const response = NextResponse.redirect(new URL(path, request.url), 303);
  // The OAuth cookie is single-use, whatever the outcome.
  // Same attributes as when set: `__Host-` cookies are only cleared by a Secure Set-Cookie.
  response.cookies.set(oauthCookieName(), "", cookieOptions(0));
  response.headers.set("cache-control", "no-store");
  return response;
}

function fail(request: NextRequest, error: SignInError) {
  return redirectTo(request, `${routes.signIn}?error=${error}`);
}

/** Google redirects here after the user picks an account. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return fail(request, "cancelled");

  const saved = decodeOAuthState(request.cookies.get(oauthCookieName())?.value);
  const state = params.get("state");
  const code = params.get("code");
  // No cookie: it expired after 10 minutes, or the flow started in another browser.
  if (!saved) return fail(request, "expired");
  if (!state || !code || !safeEqual(state, saved.state)) return fail(request, "failed");

  let identity;
  try {
    const config = googleConfig();
    const idToken = await exchangeCode(config, { code, codeVerifier: saved.codeVerifier });
    identity = await verifyGoogleIdToken(idToken, {
      clientId: config.clientId,
      nonce: saved.nonce,
      getKey: googleKeyResolver,
    });
  } catch (error) {
    // Log the reason (never the token) and show a generic message.
    console.warn("Google sign-in failed:", error instanceof Error ? error.message : error);
    return fail(request, "failed");
  }

  const db = getDb();
  const result = await upsertGoogleUser(db, identity);
  if (!result.ok) return fail(request, result.reason);

  const { token } = await createSession(db, result.userId, {
    userAgent: request.headers.get("user-agent"),
    ip: clientIp(request.headers),
  });

  const response = redirectTo(request, saved.next);
  response.cookies.set(sessionCookieName(), token, cookieOptions(SESSION_MAX_AGE_SECONDS));
  return response;
}
