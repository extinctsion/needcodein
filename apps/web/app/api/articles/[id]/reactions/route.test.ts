import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth/roles";

const state = vi.hoisted(() => ({
  user: { id: "u1", username: "riya" } as { id: string; username: string | null } | null,
  limited: false,
  calls: [] as unknown[][],
}));

vi.mock("@needcode/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/auth/server", () => ({
  getCurrentUser: async () => state.user,
  requireOnboardedUser: async () => {
    if (!state.user) throw new AuthError("unauthenticated");
    if (!state.user.username) throw new AuthError("username_required");
    return state.user;
  },
}));
vi.mock("@/lib/security/rate-limit", () => ({
  rateLimitRequest: async () =>
    state.limited ? Response.json({ error: "rate_limited" }, { status: 429 }) : null,
}));
vi.mock("@/lib/articles/reactions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/articles/reactions")>();
  const fresh = {
    counts: { LIKE: 1, INSIGHTFUL: 0, SAVE: 0 },
    mine: { LIKE: true, INSIGHTFUL: false, SAVE: false },
  };
  return {
    ...actual,
    getReactionState: async (_db: unknown, id: string) => (id === "a1" ? fresh : null),
    setReaction: async (...args: unknown[]) => {
      state.calls.push(args.slice(1));
      return args[2] === "a1" ? fresh : null;
    },
  };
});

const { GET, POST } = await import("./route");
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (id: string, body: unknown) =>
  POST(
    new NextRequest(`http://localhost/api/articles/${id}/reactions`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
    ctx(id),
  );

beforeEach(() => {
  state.user = { id: "u1", username: "riya" };
  state.limited = false;
  state.calls = [];
});

describe("reactions route", () => {
  it("sets a reaction for the signed-in user and returns the fresh state", async () => {
    const response = await post("a1", { kind: "LIKE", on: true });
    expect(response.status).toBe(200);
    expect((await response.json()).counts.LIKE).toBe(1);
    expect(state.calls).toEqual([["u1", "a1", "LIKE", true]]);
  });

  it("rejects bad bodies, signed-out users, missing usernames and floods", async () => {
    expect((await post("a1", { kind: "LOVE", on: true })).status).toBe(400);
    expect((await post("a1", { kind: "LIKE", on: "yes" })).status).toBe(400);
    state.user = { id: "u1", username: null };
    expect((await post("a1", { kind: "LIKE", on: true })).status).toBe(403);
    state.user = null;
    expect((await post("a1", { kind: "LIKE", on: true })).status).toBe(401);
    state.user = { id: "u1", username: "riya" };
    state.limited = true;
    expect((await post("a1", { kind: "LIKE", on: true })).status).toBe(429);
    expect(state.calls).toEqual([]);
  });

  it("404s unpublished articles, and GET tells signed-out readers apart", async () => {
    expect((await post("draft", { kind: "SAVE", on: true })).status).toBe(404);
    state.user = null;
    const response = await GET(new NextRequest("http://localhost/x"), ctx("a1"));
    expect((await response.json()).signedIn).toBe(false);
    expect((await GET(new NextRequest("http://localhost/x"), ctx("nope"))).status).toBe(404);
  });
});
