import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth/roles";

const state = vi.hoisted(() => ({
  user: { id: "u1", username: "riya" } as { id: string; username: string } | null,
  limited: false,
  saves: [] as unknown[],
}));

vi.mock("@/lib/auth/server", () => ({
  requireOnboardedUser: async () => {
    if (!state.user) throw new AuthError("unauthenticated");
    return state.user;
  },
}));
vi.mock("@/lib/security/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/security/rate-limit")>()),
  checkRateLimit: async () =>
    state.limited ? { ok: false, retryAfterSeconds: 30 } : { ok: true, remaining: 1 },
}));
vi.mock("@needcode/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/articles/drafts", () => ({
  saveDraft: async (_deps: unknown, authorId: string, input: unknown) => {
    state.saves.push({ authorId, input });
    return { ok: true, id: "a1", updatedAt: "2026-11-28T10:00:00.000Z", status: "DRAFT" };
  },
}));

const { previewAction, saveDraftAction } = await import("./actions");

beforeEach(() => {
  state.user = { id: "u1", username: "riya" };
  state.limited = false;
  state.saves = [];
});

describe("saveDraftAction", () => {
  const input = { id: null, expectedUpdatedAt: null, fields: { title: "x" } };

  it("saves as the signed-in user, whatever the input claims", async () => {
    const result = await saveDraftAction({ ...input, authorId: "someone-else" } as never);
    expect(result).toMatchObject({ ok: true, id: "a1" });
    expect(state.saves).toEqual([{ authorId: "u1", input }]);
  });

  it("ignores ids of the wrong type", async () => {
    await saveDraftAction({ id: { $ne: null }, expectedUpdatedAt: 5, fields: {} } as never);
    expect(state.saves).toEqual([
      { authorId: "u1", input: { id: null, expectedUpdatedAt: null, fields: {} } },
    ]);
  });

  it("refuses signed-out requests", async () => {
    state.user = null;
    expect(await saveDraftAction(input)).toMatchObject({ ok: false, problem: "signed_out" });
    expect(state.saves).toEqual([]);
  });

  it("is rate limited", async () => {
    state.limited = true;
    expect(await saveDraftAction(input)).toMatchObject({ ok: false, problem: "rate_limited" });
    expect(state.saves).toEqual([]);
  });
});

describe("previewAction", () => {
  it("renders sanitized Markdown", async () => {
    const result = await previewAction(
      "## Hello\n\n<script>alert(1)</script>\n\n```mermaid\nflowchart LR\n  A-->B\n```",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.html).toContain('id="hello"');
    expect(result.html).not.toContain("<script");
    expect(result.hasMermaid).toBe(true);
    expect(result.readingMinutes).toBeGreaterThanOrEqual(1);
  });

  it("refuses signed-out, oversized, non-string and rate-limited requests", async () => {
    expect(await previewAction({})).toMatchObject({ ok: false });
    expect(await previewAction("x".repeat(100_001))).toMatchObject({ ok: false });
    state.limited = true;
    expect(await previewAction("hi")).toMatchObject({ ok: false });
    state.limited = false;
    state.user = null;
    expect(await previewAction("hi")).toMatchObject({ ok: false });
  });
});
