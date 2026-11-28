import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth/roles";

const state = vi.hoisted(() => ({
  user: { id: "u1", username: "riya" } as { id: string; username: string } | null,
  configured: true,
  limited: false,
  created: [] as unknown[],
  scheduled: [] as (() => unknown)[],
  cleanups: 0,
  random: 0.5,
}));

// `after()` needs a live request; collect the callbacks instead.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (callback: () => unknown) => state.scheduled.push(callback),
}));
vi.mock("@/lib/media/uploads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/media/uploads")>()),
  cleanupStaleUploads: async () => {
    state.cleanups++;
    return 0;
  },
}));

vi.mock("@/lib/auth/server", () => ({
  requireOnboardedUser: async () => {
    if (!state.user) throw new AuthError("unauthenticated");
    return state.user;
  },
}));
vi.mock("@/lib/media/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/media/server")>();
  return {
    ...actual,
    uploadDeps: () =>
      state.configured
        ? {
            db: {
              mediaAsset: {
                create: async ({ data }: { data: unknown }) => {
                  state.created.push(data);
                  return { id: "m1" };
                },
              },
            },
            storage: {
              presignPut: async () => ({
                url: "https://r2.example/x?sig",
                method: "PUT",
                headers: {},
                expiresAt: "2026-11-28T19:05:00.000Z",
              }),
            },
            config: {},
          }
        : null,
  };
});
vi.mock("@/lib/security/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/rate-limit")>();
  return {
    ...actual,
    rateLimitRequest: async () => (state.limited ? actual.tooManyRequests(600) : null),
  };
});

const { POST } = await import("./route");

const reserve = (body: unknown) =>
  POST(
    new NextRequest("https://needcode.in/api/uploads", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://needcode.in" },
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.spyOn(Math, "random").mockImplementation(() => state.random);
});

afterEach(() => {
  vi.restoreAllMocks();
  state.scheduled = [];
  state.cleanups = 0;
  state.random = 0.5;
  state.user = { id: "u1", username: "riya" };
  state.configured = true;
  state.limited = false;
  state.created = [];
});

describe("POST /api/uploads", () => {
  it("issues a presigned upload for an image under 5 MB", async () => {
    const response = await reserve({ type: "image/webp", bytes: 200_000 });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ id: "m1", upload: { method: "PUT" } });
    expect(state.created).toEqual([
      expect.objectContaining({ ownerId: "u1", mime: "image/webp", bytes: 200_000 }),
    ]);
  });

  it("sometimes cleans up abandoned uploads, after responding", async () => {
    await reserve({ type: "image/png", bytes: 1000 });
    expect(state.scheduled).toHaveLength(0);

    state.random = 0.01;
    await reserve({ type: "image/png", bytes: 1000 });
    expect(state.scheduled).toHaveLength(1);
    expect(state.cleanups).toBe(0);
    await state.scheduled[0]!();
    expect(state.cleanups).toBe(1);
  });

  it("rejects a 6 MB file on the server", async () => {
    const response = await reserve({ type: "image/png", bytes: 6 * 1024 * 1024 });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "size",
      message: "Images can be at most 5 MB.",
    });
    expect(state.created).toEqual([]);
  });

  it("rejects non-images and malformed bodies on the server", async () => {
    expect((await reserve({ type: "application/pdf", bytes: 1000 })).status).toBe(400);
    expect((await reserve({ type: "image/svg+xml", bytes: 1000 })).status).toBe(400);
    expect((await reserve("nonsense")).status).toBe(400);
    expect(state.created).toEqual([]);
  });

  it("needs a signed-in user", async () => {
    state.user = null;
    expect((await reserve({ type: "image/png", bytes: 1000 })).status).toBe(401);
  });

  it("is rate limited per user", async () => {
    state.limited = true;
    const response = await reserve({ type: "image/png", bytes: 1000 });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("600");
  });

  it("answers 503 when R2 isn't configured", async () => {
    state.configured = false;
    expect((await reserve({ type: "image/png", bytes: 1000 })).status).toBe(503);
  });
});
