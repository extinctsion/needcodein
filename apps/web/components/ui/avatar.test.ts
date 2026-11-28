import { describe, expect, it } from "vitest";
import { initials } from "./avatar";

describe("initials", () => {
  it("uses the first and last word", () => {
    expect(initials("Riya Menon")).toBe("RM");
    expect(initials("  Meera   K  Iyer ")).toBe("MI");
  });

  it("uses two letters of a single word", () => {
    expect(initials("arjun")).toBe("AR");
  });

  it("handles empty names", () => {
    expect(initials("")).toBe("?");
    expect(initials(null)).toBe("?");
  });
});
