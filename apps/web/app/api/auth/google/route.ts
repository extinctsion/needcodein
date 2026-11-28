import { NextResponse, type NextRequest } from "next/server";
import {
  OAUTH_STATE_MAX_AGE_SECONDS,
  cookieOptions,
  encodeOAuthState,
  oauthCookieName,
  safeNextPath,
} from "@/lib/auth/cookies";
import { GoogleConfigError, authorizationUrl, googleConfig } from "@/lib/auth/google";
import { randomToken } from "@/lib/auth/tokens";
import { routes } from "@/lib/routes";

/**
 * Starts Google sign-in: stores state, nonce and the PKCE verifier in a short-lived cookie,
 * then sends the browser to Google. `?next=/path` is where to land afterwards.
 */
export function GET(request: NextRequest) {
  let config;
  try {
    config = googleConfig();
  } catch (error) {
    if (!(error instanceof GoogleConfigError)) throw error;
    return NextResponse.redirect(new URL(`${routes.signIn}?error=unavailable`, request.url), 303);
  }

  const state = randomToken(32);
  const nonce = randomToken(32);
  const codeVerifier = randomToken(48);
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));

  const response = NextResponse.redirect(
    authorizationUrl(config, { state, nonce, codeVerifier }),
    303,
  );
  response.cookies.set(
    oauthCookieName(),
    encodeOAuthState({ state, nonce, codeVerifier, next }),
    cookieOptions(OAUTH_STATE_MAX_AGE_SECONDS),
  );
  response.headers.set("cache-control", "no-store");
  return response;
}
