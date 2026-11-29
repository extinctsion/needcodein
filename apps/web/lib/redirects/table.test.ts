import { describe, expect, it, vi } from "vitest";
import { redirectTable } from "./table";

describe("redirectTable", () => {
  it("looks up rows, keeps them for the TTL, then reloads", async () => {
    let time = 0;
    const load = vi
      .fn()
      .mockResolvedValueOnce([{ fromPath: "/old", toPath: "/new", statusCode: 301 }])
      .mockResolvedValueOnce([{ fromPath: "/old", toPath: "/newer", statusCode: 302 }]);
    const find = redirectTable(load, 1000, () => time);

    expect(await find("/old")).toEqual({ to: "/new", status: 301 });
    expect(await find("/other")).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);

    time = 1000;
    expect(await find("/old")).toEqual({ to: "/newer", status: 302 });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("falls back to 301 for odd status codes, and to no redirects when loading fails", async () => {
    const odd = redirectTable(async () => [{ fromPath: "/a", toPath: "/b", statusCode: 200 }]);
    expect(await odd("/a")).toEqual({ to: "/b", status: 301 });

    vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken = redirectTable(() => Promise.reject(new Error("down")));
    expect(await broken("/a")).toBeNull();
  });
});
