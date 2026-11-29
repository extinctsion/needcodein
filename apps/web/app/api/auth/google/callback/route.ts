import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import { cookieOptions, decodeOAuthState, oauthCookieName } from "@/lib/auth/cookies";
import { exchangeCode, googleConfig } from "@/lib/auth/google";
import { googleKeyResolver, verifyGoogleIdToken } from "@/lib/auth/id-token";
import { redirectWithNewSession } from "@/lib/auth/start-session";
import { safeEqual } from "@/lib/auth/tokens";
import { upsertGoogleUser } from "@/lib/auth/users";
import { onboardingPath, routes } from "@/lib/routes";
import { rateLimitRequest } from "@/lib/security/rate-limit";
import { serializeThemeCookie } from "@/lib/theme";

type SignInError = "cancelled" | "expired" | "failed" | "banned" | "email_conflict" | "unavailable";

/** The OAuth cookie is single-use, whatever the outcome. */
function clearOAuthCookie(response: NextResponse) {
  // Same attributes as when set: `__Host-` cookies are only cleared by a Secure Set-Cookie.
  response.cookies.set(oauthCookieName(), "", cookieOptions(0));
  return response;
}

function fail(request: NextRequest, error: SignInError) {
  const response = NextResponse.redirect(
    new URL(`${routes.signIn}?error=${error}`, request.url),
    303,
  );
  response.headers.set("cache-control", "no-store");
  return clearOAuthCookie(response);
}

/** Google redirects here after the user picks an account. */
export async function GET(request: NextRequest) {
  // Before any call to Google. The OAuth cookie is left alone, so a retry within it can still work.
  const limited = await rateLimitRequest(request, "auth", { format: "html" });
  if (limited) return limited;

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

  // New users choose a username first, then carry on to where they were going.
  const next = result.hasUsername ? saved.next : onboardingPath(saved.next);
  const response = await redirectWithNewSession(db, request, result.userId, next);
  // Their saved theme, on this device too. "System" leaves a choice made while signed out alone.
  if (result.theme !== "SYSTEM") {
    const theme = result.theme === "DARK" ? "dark" : "light";
    response.headers.append(
      "set-cookie",
      serializeThemeCookie(theme, { secure: request.nextUrl.protocol === "https:" }),
    );
  }
  return clearOAuthCookie(response);
}
