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
vi.mock("@/lib/moderation/reports", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/moderation/reports")>();
  return {
    ...actual,
    createReport: async (...args: unknown[]) => {
      state.calls.push(args.slice(1));
      const input = args[2] as { targetId: string };
      if (input.targetId === "gone") return { problem: "not_found" };
      return { status: input.targetId === "again" ? "already_reported" : "created" };
    },
  };
});

const { POST } = await import("./route");
const post = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/reports", { method: "POST", body: JSON.stringify(body) }),
  );
const good = { targetType: "COMMENT", targetId: "c1", reason: "SPAM" };

beforeEach(() => {
  state.user = { id: "u1", username: "riya" };
  state.limited = false;
  state.calls = [];
});

describe("reports route", () => {
  it("files a report, and says so when one is already open", async () => {
    expect((await post({ ...good, note: "buy now" })).status).toBe(201);
    expect(state.calls).toEqual([
      ["u1", { targetType: "COMMENT", targetId: "c1", reason: "SPAM", note: "buy now" }],
    ]);
    const again = await post({ ...good, targetId: "again" });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ status: "already_reported" });
    expect((await post({ ...good, targetId: "gone" })).status).toBe(404);
  });

  it("rejects bad bodies, signed-out users, missing usernames and floods", async () => {
    expect((await post({ ...good, reason: "BORING" })).status).toBe(400);
    expect((await post({ ...good, targetType: "USER" })).status).toBe(400);
    expect((await post({ ...good, targetId: "" })).status).toBe(400);
    expect((await post({ ...good, note: 5 })).status).toBe(400);
    state.user = { id: "u1", username: null };
    expect((await post(good)).status).toBe(403);
    state.user = null;
    expect((await post(good)).status).toBe(401);
    state.user = { id: "u1", username: "riya" };
    state.limited = true;
    expect((await post(good)).status).toBe(429);
    expect(state.calls).toEqual([]);
  });
});
