import { afterEach, describe, expect, it, vi } from "vitest";

const consume = vi.hoisted(() => vi.fn());
vi.mock("@needcode/db", () => ({
  getDb: () => ({}),
  consumeRateLimit: consume,
  pruneRateLimits: vi.fn(async () => 0),
}));

const {
  RATE_LIMITS,
  checkRateLimit,
  rateLimitKey,
  rateLimitRequest,
  retryMessage,
  tooManyRequests,
} = await import("./rate-limit");

afterEach(() => {
  consume.mockReset();
  vi.restoreAllMocks();
});

describe("rateLimitKey", () => {
  const env = { SESSION_SECRET: "test-secret" };

  it("keys users by ID", () => {
    expect(rateLimitKey("comment", { userId: "u1" }, env)).toBe("comment:user:u1");
  });

  it("never stores the IP address itself", () => {
    const key = rateLimitKey("auth", { ip: "203.0.113.7" }, env);
    expect(key).toMatch(/^auth:ip:[\w-]{32}$/);
    expect(key).not.toContain("203.0.113.7");
    expect(rateLimitKey("auth", { ip: "203.0.113.7" }, env)).toBe(key);
    expect(rateLimitKey("auth", { ip: "203.0.113.8" }, env)).not.toBe(key);
    expect(rateLimitKey("auth", { ip: "203.0.113.7" }, { SESSION_SECRET: "other" })).not.toBe(key);
  });

  it("keeps policies apart", () => {
    expect(rateLimitKey("auth", { userId: "u1" }, env)).not.toBe(
      rateLimitKey("upload", { userId: "u1" }, env),
    );
  });
});

describe("checkRateLimit", () => {
  it("passes the policy's rule to the counter", async () => {
    consume.mockResolvedValue({ ok: true, remaining: 9 });
    await checkRateLimit("comment", { userId: "u1" });
    expect(consume).toHaveBeenCalledWith({}, "comment:user:u1", RATE_LIMITS.comment);
  });

  it("allows the request when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    consume.mockRejectedValue(new Error("connection refused"));
    expect(await checkRateLimit("report", { userId: "u1" })).toEqual({
      ok: true,
      remaining: RATE_LIMITS.report.limit,
    });
  });
});

describe("tooManyRequests", () => {
  it("returns 429 with Retry-After", async () => {
    const response = tooManyRequests(90);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("90");
    expect(await response.json()).toEqual({
      error: "rate_limited",
      message: "Too many requests. Try again in 2 minutes.",
      retryAfter: 90,
    });
  });

  it("can answer with a page for browser navigations", async () => {
    const response = tooManyRequests(30, "html");
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("30");
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("Try again in 30 seconds.");
  });

  it("words short and long waits", () => {
    expect(retryMessage(1)).toBe("Too many requests. Try again in 1 second.");
    expect(retryMessage(45)).toBe("Too many requests. Try again in 45 seconds.");
    expect(retryMessage(60)).toBe("Too many requests. Try again in 1 minute.");
  });
});

describe("rateLimitRequest", () => {
  const request = new Request("https://needcode.in/api/x", {
    headers: { "x-nf-client-connection-ip": "198.51.100.1" },
  });

  it("returns null under the limit and 429 over it", async () => {
    consume.mockResolvedValueOnce({ ok: true, remaining: 0 });
    expect(await rateLimitRequest(request, "auth")).toBeNull();

    consume.mockResolvedValueOnce({ ok: false, retryAfterSeconds: 30 });
    const limited = await rateLimitRequest(request, "auth");
    expect(limited?.status).toBe(429);
    expect(limited?.headers.get("retry-after")).toBe("30");
  });

  it("counts per user when signed in, otherwise per IP", async () => {
    consume.mockResolvedValue({ ok: true, remaining: 1 });
    await rateLimitRequest(request, "upload", { userId: "u42" });
    expect(consume.mock.calls[0]?.[1]).toBe("upload:user:u42");
    await rateLimitRequest(request, "auth");
    expect(consume.mock.calls[1]?.[1]).toMatch(/^auth:ip:/);
  });
});
