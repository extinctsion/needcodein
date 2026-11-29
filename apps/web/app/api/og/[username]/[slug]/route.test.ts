import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/articles/public", () => ({
  getArticlePage: async (username: string) =>
    username === "ada"
      ? { title: "Designing an LRU cache", author: { name: "Ada" }, readingMinutes: 7 }
      : null,
}));

const { GET } = await import("./route");

function get(username: string, slug: string) {
  return GET(new Request("http://localhost/"), {
    params: Promise.resolve({ username, slug }),
  } as never);
}

describe("GET /api/og/[username]/[slug]", () => {
  it("renders a PNG card for a published article", async () => {
    const response = await get("ada", "lru-cache");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).not.toContain("immutable");
    const png = Buffer.from(await response.arrayBuffer());
    expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
  });

  it("is 404 for an unknown article", async () => {
    expect((await get("nobody", "nothing")).status).toBe(404);
  });
});
