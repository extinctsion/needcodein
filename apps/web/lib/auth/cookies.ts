// Cookie names and options for sign-in. Kept free of `next/headers` so they are easy to test.

/** Session lifetime. Sessions are not extended: after 30 days the user signs in again. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
/** How long the user has to finish signing in at Google. */
export const OAUTH_STATE_MAX_AGE_SECONDS = 60 * 10;

/**
 * Cookies are `Secure` everywhere except plain-http local development.
 * Secure cookies get the `__Host-` prefix: the browser then refuses them unless they are Secure,
 * have `Path=/` and no `Domain`, so they stay on needcode.in and are never sent to subdomains
 * such as admin.needcode.in.
 */
export function isSecureContext(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV === "production";
}

export function sessionCookieName(secure = isSecureContext()): string {
  return secure ? "__Host-needcode_session" : "needcode_session";
}

export function oauthCookieName(secure = isSecureContext()): string {
  return secure ? "__Host-needcode_oauth" : "needcode_oauth";
}

export type CookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
};

export function cookieOptions(maxAge: number, secure = isSecureContext()): CookieOptions {
  return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge };
}

/** What the sign-in start route remembers in the short-lived OAuth cookie. */
export type OAuthState = {
  state: string;
  nonce: string;
  codeVerifier: string;
  next: string;
};

export function encodeOAuthState(value: OAuthState): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function decodeOAuthState(raw: string | undefined): OAuthState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<OAuthState>;
    if (
      typeof value.state === "string" &&
      typeof value.nonce === "string" &&
      typeof value.codeVerifier === "string" &&
      typeof value.next === "string"
    ) {
      return {
        state: value.state,
        nonce: value.nonce,
        codeVerifier: value.codeVerifier,
        next: value.next,
      };
    }
  } catch {
    // fall through
  }
  return null;
}

/**
 * Returns `next` if it is a path on this site, or `/` otherwise. Blocks open redirects such as
 * `//evil.com`, `/\evil.com`, `https://evil.com` and anything with control characters.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f\u007f]/.test(next)) return "/";
  try {
    const url = new URL(next, "http://localhost");
    if (url.origin !== "http://localhost") return "/";
    if (url.pathname.startsWith("/api/")) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
