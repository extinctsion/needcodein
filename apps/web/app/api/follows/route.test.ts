import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth/roles";

const state = vi.hoisted(() => ({
  user: { id: "u1", username: "riya" } as { id: string; username: string | null } | null,
  limited: false,
  calls: [] as unknown[][],
  revalidated: [] as string[],
}));

vi.mock("next/cache", () => ({ revalidateTag: (tag: string) => state.revalidated.push(tag) }));
vi.mock("@needcode/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/auth/server", () => ({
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
vi.mock("@/lib/follows", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/follows")>();
  return {
    ...actual,
    setFollow: async (...args: unknown[]) => {
      state.calls.push(args.slice(1));
      if (args[3] === "riya") return { ok: false, problem: "self" };
      if (args[3] === "ghost") return { ok: false, problem: "not_found" };
      return { ok: true, following: args[4], targetId: "t1" };
    },
  };
});

const { POST } = await import("./route");
const post = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/follows", { method: "POST", body: JSON.stringify(body) }),
  );

beforeEach(() => {
  state.user = { id: "u1", username: "riya" };
  state.limited = false;
  state.calls = [];
  state.revalidated = [];
});

describe("follows route", () => {
  it("follows a user and refreshes their profile", async () => {
    const response = await post({ kind: "user", target: "Ada", on: true });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ following: true });
    expect(state.calls).toEqual([["u1", "user", "Ada", true]]);
    expect(state.revalidated).toEqual(["profile-path:ada"]);
  });

  it("unfollows a tag without touching profile caches", async () => {
    expect(await (await post({ kind: "tag", target: "dsa", on: false })).json()).toEqual({
      following: false,
    });
    expect(state.revalidated).toEqual([]);
  });

  it("rejects bad bodies, yourself, unknown targets, signed-out users and floods", async () => {
    expect((await post({ kind: "team", target: "x", on: true })).status).toBe(400);
    expect((await post({ kind: "user", target: "", on: true })).status).toBe(400);
    expect((await post({ kind: "user", target: "x", on: "yes" })).status).toBe(400);
    expect((await post({ kind: "user", target: "riya", on: true })).status).toBe(400);
    expect((await post({ kind: "user", target: "ghost", on: true })).status).toBe(404);
    state.limited = true;
    expect((await post({ kind: "user", target: "x", on: true })).status).toBe(429);
    state.user = { id: "u1", username: null };
    expect((await post({ kind: "user", target: "x", on: true })).status).toBe(403);
    state.user = null;
    expect((await post({ kind: "user", target: "x", on: true })).status).toBe(401);
  });
});
