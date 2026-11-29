import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  tags: [] as [string, unknown][],
  paths: [] as string[],
  limited: false,
}));

vi.mock("next/cache", () => ({
  revalidateTag: (tag: string, profile: unknown) => state.tags.push([tag, profile]),
  revalidatePath: (path: string) => state.paths.push(path),
}));
vi.mock("@/lib/security/rate-limit", () => ({
  rateLimitRequest: async () =>
    state.limited ? Response.json({ error: "rate_limited" }, { status: 429 }) : null,
}));

const { POST } = await import("./route");

function call(body: unknown, authorization?: string) {
  return POST(
    new Request("https://needcode.in/api/revalidate", {
      method: "POST",
      headers: authorization ? { authorization } : {},
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/revalidate", () => {
  beforeEach(() => {
    vi.stubEnv("REVALIDATE_SECRET", "s3cret");
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.tags = [];
    state.paths = [];
    state.limited = false;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("refreshes the given tags and paths with the right secret", async () => {
    const response = await call(
      { tags: ["article:a1", "article:a1", "topic:t1"], paths: ["/@riya/x"] },
      "Bearer s3cret",
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      revalidated: { paths: ["/@riya/x"], tags: ["article:a1", "topic:t1"] },
    });
    expect(state.tags).toEqual([
      ["article:a1", { expire: 0 }],
      ["topic:t1", { expire: 0 }],
    ]);
    expect(state.paths).toEqual(["/@riya/x"]);
  });

  it.each([undefined, "Bearer wrong", "s3cret", "Bearer s3cret2", "Bearer "])(
    "answers 401 for authorization %s",
    async (authorization) => {
      const response = await call({ tags: ["a"] }, authorization);
      expect(response.status).toBe(401);
      expect(state.tags).toEqual([]);
    },
  );

  it("answers 503 when no secret is configured, even to an empty bearer", async () => {
    vi.stubEnv("REVALIDATE_SECRET", "");
    expect((await call({ tags: ["a"] }, "Bearer ")).status).toBe(503);
  });

  it.each([
    ["not JSON", "{"],
    ["an array", ["a"]],
    ["nothing to do", {}],
    ["tags not an array", { tags: "a" }],
    ["a non-string tag", { tags: [1] }],
    ["an empty tag", { tags: [""] }],
    ["a long tag", { tags: ["x".repeat(257)] }],
    ["a relative path", { paths: ["x"] }],
    ["a protocol-relative path", { paths: ["//evil.example"] }],
    ["too many tags", { tags: Array.from({ length: 101 }, (_, i) => `t${i}`) }],
  ])("answers 400 for %s", async (_, body) => {
    const response = await call(body, "Bearer s3cret");
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("invalid_body");
  });

  it("is rate limited before the secret is checked", async () => {
    state.limited = true;
    expect((await call({ tags: ["a"] })).status).toBe(429);
  });
});
