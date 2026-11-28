import { describe, expect, it } from "vitest";
import { readingMinutes } from "./reading-time";

const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");

describe("readingMinutes", () => {
  it("returns at least one minute for empty or short text", () => {
    expect(readingMinutes("")).toBe(1);
    expect(readingMinutes("Hello world")).toBe(1);
  });

  it("counts about 230 words per minute", () => {
    expect(readingMinutes(words(230 * 5))).toBe(5);
  });

  it("counts code blocks at half weight", () => {
    const body = `${words(230)}\n\n\`\`\`ts\n${words(460)}\n\`\`\``;
    expect(readingMinutes(body)).toBe(2);
  });
});
