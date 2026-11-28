import { describe, expect, it } from "vitest";
import { formatSavedAgo } from "./time";

describe("formatSavedAgo", () => {
  const saved = new Date("2026-11-28T10:00:00Z");
  const at = (seconds: number) => saved.getTime() + seconds * 1000;

  it("reads naturally", () => {
    expect(formatSavedAgo(saved, at(5))).toBe("just now");
    expect(formatSavedAgo(saved, at(-5))).toBe("just now");
    expect(formatSavedAgo(saved, at(60))).toBe("1 min ago");
    expect(formatSavedAgo(saved, at(125))).toBe("2 min ago");
    expect(formatSavedAgo(saved, at(2 * 3600))).toBe("2 h ago");
    expect(formatSavedAgo(saved, at(3 * 86400))).toBe("on 28 Nov 2026");
  });
});
