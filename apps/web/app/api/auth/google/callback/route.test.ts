import { webcrypto } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { encodeOAuthState, oauthCookieName, sessionCookieName } from "@/lib/auth/cookies";
import { GOOGLE_TOKEN_URL } from "@/lib/auth/google";
import { GOOGLE_JWKS_URL } from "@/lib/auth/id-token";
import { sha256Hex } from "@/lib/auth/tokens";

// The whole callback, with Google's token and key endpoints and the database faked.

type UserRow = {
  id: string;
  googleSub: string | null;
  email: string | null;
  username?: string | null;
  name: string | null;
  avatarUrl: string | null;
  bannedAt: Date | null;
  deletedAt: Date | null;
};
const db = vi.hoisted(() => ({
  users: [] as UserRow[],
  sessions: new Map<
    string,
    { id: string; userId: string; app: string; userAgent: string | null }
  >(),
}));

vi.mock("@needcode/db", () => ({
  getDb: () => ({
    user: {
      findUnique: async ({ where }: { where: Record<string, string> }) => {
        const [key, value] = Object.entries(where)[0]!;
        return db.users.find((u) => u[key as keyof UserRow] === value) ?? null;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<UserRow> }) =>
        Object.assign(
          db.users.find((u) => u.id === where.id)!,
          data,
        ),
      create: async ({ data }: { data: Partial<UserRow> }) => {
        const row = {
          id: `u${db.users.length + 1}`,
          googleSub: null,
          email: null,
          name: null,
          avatarUrl: null,
          bannedAt: null,
          deletedAt: null,
          ...data,
        };
        db.users.push(row);
        return row;
      },
    },
    session: {
      create: async ({
        data,
      }: {
        data: { id: string; userId: string; app: string; userAgent: string | null };
      }) => {
        db.sessions.set(data.id, data);
        return data;
      },
    },
  }),
}));

// Rate limiting is tested in lib/security; here it only needs to say yes or no.
const limiter = vi.hoisted(() => ({ ok: true }));
vi.mock("@/lib/security/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/rate-limit")>();
  return {
    ...actual,
    rateLimitRequest: async () => (limiter.ok ? null : actual.tooManyRequests(120, "html")),
  };
});

const { GET } = await import("./route");

const CLIENT_ID = "test-client.apps.googleusercontent.com";
const STATE = "state-123";
const NONCE = "nonce-456";
const NOW = Math.floor(Date.now() / 1000);
let keys: webcrypto.CryptoKeyPair;
let publicJwk: webcrypto.JsonWebKey;

beforeAll(async () => {
  vi.stubEnv("GOOGLE_CLIENT_ID", CLIENT_ID);
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-secret");
  vi.stubEnv("APP_URL", "http://localhost:3000");
  keys = await webcrypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  publicJwk = await webcrypto.subtle.exportKey("jwk", keys.publicKey);
});

afterEach(() => {
  vi.unstubAllGlobals();
  limiter.ok = true;
  db.users.length = 0;
  db.sessions.clear();
});

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

async function idToken(overrides: Record<string, unknown> = {}) {
  const input = `${b64({ alg: "RS256", kid: "k1", typ: "JWT" })}.${b64({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "google-sub-1",
    iat: NOW,
    exp: NOW + 3600,
    nonce: NONCE,
    email: "ada@example.com",
    email_verified: true,
    name: "Ada Lovelace",
    ...overrides,
  })}`;
  const signature = await webcrypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    keys.privateKey,
    Buffer.from(input),
  );
  return `${input}.${Buffer.from(signature).toString("base64url")}`;
}

function fakeGoogle(token: string) {
  const fetchMock = vi.fn(async (url: string | URL) => {
    if (String(url) === GOOGLE_TOKEN_URL) return Response.json({ id_token: token });
    if (String(url) === GOOGLE_JWKS_URL) {
      return Response.json({ keys: [{ ...publicJwk, kid: "k1", alg: "RS256", use: "sig" }] });
    }
    throw new Error(`Unexpected fetch ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function callback(query: string, { cookie = true, next = "/write" } = {}) {
  const request = new NextRequest(`http://localhost:3000/api/auth/google/callback?${query}`, {
    headers: { "user-agent": "vitest" },
  });
  if (cookie) {
    request.cookies.set(
      oauthCookieName(),
      encodeOAuthState({ state: STATE, nonce: NONCE, codeVerifier: "verifier", next }),
    );
  }
  return GET(request);
}

describe("GET /api/auth/google/callback", () => {
  it("signs a new user in, stores a hashed session and sends them to onboarding", async () => {
    const fetchMock = fakeGoogle(await idToken());
    const response = await callback(`state=${STATE}&code=abc`);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost:3000/onboarding?next=%2Fwrite");

    const sessionCookie = response.cookies.get(sessionCookieName());
    expect(sessionCookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    expect(response.cookies.get(oauthCookieName())?.value).toBe("");

    expect(db.users).toHaveLength(1);
    expect(db.users[0]).toMatchObject({ googleSub: "google-sub-1", email: "ada@example.com" });
    const stored = db.sessions.get(sha256Hex(sessionCookie!.value));
    expect(stored).toMatchObject({ userId: "u1", app: "WEB", userAgent: "vitest" });

    const tokenCall = fetchMock.mock.calls.find(([url]) => String(url) === GOOGLE_TOKEN_URL)!;
    const body = new URLSearchParams(
      (tokenCall as unknown as [string, RequestInit])[1].body as URLSearchParams,
    );
    expect(body.get("code_verifier")).toBe("verifier");
    expect(body.get("redirect_uri")).toBe("http://localhost:3000/api/auth/google/callback");
  });

  it("sends a returning user with a username straight to `next`", async () => {
    db.users.push({
      id: "u1",
      googleSub: "google-sub-1",
      email: "ada@example.com",
      username: "ada",
      name: "Ada",
      avatarUrl: null,
      bannedAt: null,
      deletedAt: null,
    });
    fakeGoogle(await idToken());
    const response = await callback(`state=${STATE}&code=abc`);
    expect(response.headers.get("location")).toBe("http://localhost:3000/write");
    expect(db.sessions.size).toBe(1);
  });

  it("keeps a returning user without a username on onboarding, home as the default", async () => {
    db.users.push({
      id: "u1",
      googleSub: "google-sub-1",
      email: "ada@example.com",
      username: null,
      name: "Ada",
      avatarUrl: null,
      bannedAt: null,
      deletedAt: null,
    });
    fakeGoogle(await idToken());
    const response = await callback(`state=${STATE}&code=abc`, { next: "/" });
    expect(response.headers.get("location")).toBe("http://localhost:3000/onboarding");
  });

  it("rejects a state that doesn't match the cookie", async () => {
    fakeGoogle(await idToken());
    const response = await callback("state=forged&code=abc");
    expect(response.headers.get("location")).toBe("http://localhost:3000/sign-in?error=failed");
    expect(db.sessions.size).toBe(0);
  });

  it("asks to start again without the OAuth cookie", async () => {
    fakeGoogle(await idToken());
    const response = await callback(`state=${STATE}&code=abc`, { cookie: false });
    expect(response.headers.get("location")).toBe("http://localhost:3000/sign-in?error=expired");
  });

  it("handles the user cancelling at Google", async () => {
    const response = await callback(`error=access_denied&state=${STATE}`);
    expect(response.headers.get("location")).toBe("http://localhost:3000/sign-in?error=cancelled");
  });

  it("refuses an ID token with the wrong nonce or an unverified email", async () => {
    fakeGoogle(await idToken({ nonce: "other" }));
    expect((await callback(`state=${STATE}&code=abc`)).headers.get("location")).toContain(
      "error=failed",
    );
    fakeGoogle(await idToken({ email_verified: false }));
    expect((await callback(`state=${STATE}&code=abc`)).headers.get("location")).toContain(
      "error=failed",
    );
    expect(db.users).toHaveLength(0);
  });

  it("refuses banned users", async () => {
    db.users.push({
      id: "u1",
      googleSub: "google-sub-1",
      email: "ada@example.com",
      name: null,
      avatarUrl: null,
      bannedAt: new Date(),
      deletedAt: null,
    });
    fakeGoogle(await idToken());
    const response = await callback(`state=${STATE}&code=abc`);
    expect(response.headers.get("location")).toBe("http://localhost:3000/sign-in?error=banned");
    expect(db.sessions.size).toBe(0);
  });
  it("answers 429 with Retry-After when rate limited, before calling Google", async () => {
    limiter.ok = false;
    const fetchMock = fakeGoogle(await idToken());
    const response = await callback(`state=${STATE}&code=abc`);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("120");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.sessions.size).toBe(0);
  });
});
