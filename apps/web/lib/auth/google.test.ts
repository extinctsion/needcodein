import { describe, expect, it, vi } from "vitest";
import {
  GOOGLE_TOKEN_URL,
  GoogleConfigError,
  TokenExchangeError,
  authorizationUrl,
  exchangeCode,
  googleConfig,
} from "./google";
import { pkceChallenge } from "./tokens";

const config = {
  clientId: "id",
  clientSecret: "secret",
  redirectUri: "https://needcode.in/api/auth/google/callback",
};

describe("googleConfig", () => {
  it("needs a client ID and secret", () => {
    expect(() => googleConfig({})).toThrow(GoogleConfigError);
    expect(() => googleConfig({ GOOGLE_CLIENT_ID: "id" })).toThrow(GoogleConfigError);
  });

  it("uses GOOGLE_REDIRECT_URI when set", () => {
    expect(
      googleConfig({
        GOOGLE_CLIENT_ID: "id",
        GOOGLE_CLIENT_SECRET: "s",
        GOOGLE_REDIRECT_URI: "https://x.test/cb",
      }).redirectUri,
    ).toBe("https://x.test/cb");
  });

  it("builds the callback from the site URL otherwise, so previews work", () => {
    expect(
      googleConfig({
        GOOGLE_CLIENT_ID: "id",
        GOOGLE_CLIENT_SECRET: "s",
        CONTEXT: "deploy-preview",
        DEPLOY_PRIME_URL: "https://deploy-preview-7--needcodein.netlify.app",
      }).redirectUri,
    ).toBe("https://deploy-preview-7--needcodein.netlify.app/api/auth/google/callback");
  });
});

describe("authorizationUrl", () => {
  it("asks for an OpenID code with PKCE S256, state and nonce", () => {
    const url = authorizationUrl(config, { state: "st", nonce: "no", codeVerifier: "verifier" });
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const params = Object.fromEntries(url.searchParams);
    expect(params).toMatchObject({
      client_id: "id",
      redirect_uri: config.redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state: "st",
      nonce: "no",
      code_challenge: pkceChallenge("verifier"),
      code_challenge_method: "S256",
    });
    expect(url.searchParams.has("client_secret")).toBe(false);
  });
});

describe("exchangeCode", () => {
  it("posts the code and verifier and returns the ID token", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ id_token: "jwt", access_token: "ignored" }),
    );
    await expect(exchangeCode(config, { code: "c", codeVerifier: "v" }, fetchImpl)).resolves.toBe(
      "jwt",
    );
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(GOOGLE_TOKEN_URL);
    expect(init.method).toBe("POST");
    const body = new URLSearchParams(init.body as URLSearchParams);
    expect(Object.fromEntries(body)).toEqual({
      grant_type: "authorization_code",
      code: "c",
      code_verifier: "v",
      client_id: "id",
      client_secret: "secret",
      redirect_uri: config.redirectUri,
    });
  });

  it("fails on an error response or a missing ID token", async () => {
    const failing = vi.fn(async () => new Response("{}", { status: 400 }));
    await expect(exchangeCode(config, { code: "c", codeVerifier: "v" }, failing)).rejects.toThrow(
      TokenExchangeError,
    );
    const empty = vi.fn(async () => Response.json({ access_token: "x" }));
    await expect(exchangeCode(config, { code: "c", codeVerifier: "v" }, empty)).rejects.toThrow(
      TokenExchangeError,
    );
  });
});
