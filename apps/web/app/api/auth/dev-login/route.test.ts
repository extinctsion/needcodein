import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionCookieName } from "@/lib/auth/cookies";
import { sha256Hex } from "@/lib/auth/tokens";

type UserRow = { id: string; username: string; bannedAt: Date | null; deletedAt: Date | null };
const db = vi.hoisted(() => ({
  users: [] as UserRow[],
  sessions: new Map<string, { userId: string }>(),
  queries: 0,
}));

vi.mock("@needcode/db", () => ({
  getDb: () => ({
    user: {
      findUnique: async ({ where }: { where: { username: string } }) => {
        db.queries++;
        return db.users.find((u) => u.username === where.username) ?? null;
      },
    },
    session: {
      create: async ({ data }: { data: { id: string; userId: string } }) => {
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

const { POST } = await import("./route");

function login(
  username: string,
  { origin = "http://localhost:3000", next = "/write" }: { origin?: string; next?: string } = {},
) {
  return POST(
    new NextRequest("http://localhost:3000/api/auth/dev-login", {
      method: "POST",
      headers: { origin },
      body: new URLSearchParams({ username, next }),
    }),
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  limiter.ok = true;
});

beforeEach(() => {
  db.users = [
    { id: "u1", username: "riya", bannedAt: null, deletedAt: null },
    { id: "u2", username: "spammer", bannedAt: new Date(), deletedAt: null },
  ];
  db.sessions.clear();
  db.queries = 0;
});

describe("POST /api/auth/dev-login", () => {
  it("is impossible in production, even with DEV_LOGIN_ENABLED=true", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEV_LOGIN_ENABLED", "true");
    const response = await login("riya");
    expect(response.status).toBe(404);
    expect(response.cookies.get(sessionCookieName())).toBeUndefined();
    expect(db.queries).toBe(0);
    expect(db.sessions.size).toBe(0);
  });

  it("is off in development unless DEV_LOGIN_ENABLED=true", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_LOGIN_ENABLED", "false");
    expect((await login("riya")).status).toBe(404);
    expect(db.queries).toBe(0);
  });

  describe("when enabled", () => {
    const enable = () => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("DEV_LOGIN_ENABLED", "true");
    };

    it("signs in as a seeded user and redirects to `next`", async () => {
      enable();
      const response = await login("Riya");
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("http://localhost:3000/write");
      const token = response.cookies.get(sessionCookieName())?.value;
      expect(db.sessions.get(sha256Hex(token!))).toMatchObject({ userId: "u1" });
    });

    it("answers 429 with Retry-After when rate limited", async () => {
      enable();
      limiter.ok = false;
      const response = await login("riya");
      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("120");
      expect(db.sessions.size).toBe(0);
    });

    it("refuses cross-site requests", async () => {
      enable();
      expect((await login("riya", { origin: "https://evil.example" })).status).toBe(403);
      expect(db.sessions.size).toBe(0);
    });

    it("refuses unknown and banned users", async () => {
      enable();
      for (const username of ["nobody", "spammer", ""]) {
        const response = await login(username);
        expect(response.headers.get("location")).toBe(
          "http://localhost:3000/sign-in?error=dev_login",
        );
      }
      expect(db.sessions.size).toBe(0);
    });

    it("never redirects off-site", async () => {
      enable();
      const response = await login("riya", { next: "https://evil.example" });
      expect(response.headers.get("location")).toBe("http://localhost:3000/");
    });
  });
});
