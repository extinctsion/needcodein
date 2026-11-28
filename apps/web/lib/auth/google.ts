import { siteUrl } from "@/lib/site";
import { pkceChallenge } from "./tokens";

export const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const CALLBACK_PATH = "/api/auth/google/callback";

export type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

export class GoogleConfigError extends Error {
  constructor() {
    super("Google sign-in is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.");
    this.name = "GoogleConfigError";
  }
}

/**
 * Reads the OAuth client from the environment. `GOOGLE_REDIRECT_URI` is optional: without it the
 * callback is built from `siteUrl()`, so Netlify deploy previews redirect back to themselves.
 */
export function googleConfig(env: Record<string, string | undefined> = process.env): GoogleConfig {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) throw new GoogleConfigError();
  const redirectUri = env.GOOGLE_REDIRECT_URI?.trim() || new URL(CALLBACK_PATH, siteUrl(env)).href;
  return { clientId, clientSecret, redirectUri };
}

export function authorizationUrl(
  config: GoogleConfig,
  { state, nonce, codeVerifier }: { state: string; nonce: string; codeVerifier: string },
): URL {
  const url = new URL(GOOGLE_AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: pkceChallenge(codeVerifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url;
}

export class TokenExchangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenExchangeError";
  }
}

/** Swaps the authorization code for tokens and returns the ID token. We never keep Google's access token. */
export async function exchangeCode(
  config: GoogleConfig,
  { code, codeVerifier }: { code: string; codeVerifier: string },
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const response = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      code_verifier: codeVerifier,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
    }),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new TokenExchangeError(`Google token endpoint returned ${response.status}`);
  }
  const body = (await response.json()) as { id_token?: unknown };
  if (typeof body.id_token !== "string") throw new TokenExchangeError("No ID token in response");
  return body.id_token;
}
