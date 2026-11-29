import { describe, expect, it } from "vitest";
import { HIT_END as E, HIT_START as S, parseSearchQuery, parseSnippet, searchHref } from "./query";

describe("parseSearchQuery", () => {
  it("trims, collapses spaces and takes the first value", () => {
    expect(parseSearchQuery({ q: "  fan-out \n  queue " })).toBe("fan-out queue");
    expect(parseSearchQuery({ q: ["a", "b"] })).toBe("a");
    expect(parseSearchQuery({})).toBe("");
    expect(parseSearchQuery({ q: "x".repeat(500) })).toHaveLength(200);
  });
});

describe("searchHref", () => {
  it("encodes the query", () => {
    expect(searchHref("a&b c")).toBe("/search?q=a%26b%20c");
    expect(searchHref("")).toBe("/search");
  });
});

describe("parseSnippet", () => {
  it("flags hits and strips Markdown", () => {
    expect(
      parseSnippet(`## 2. ${S}Fan${E}-out on **write**\n- use a [queue](https://x.io)`),
    ).toEqual([
      { text: "2. ", hit: false },
      { text: "Fan", hit: true },
      { text: "-out on write use a queue", hit: false },
    ]);
  });

  it("keeps HTML-looking text out", () => {
    expect(parseSnippet(`<img src=x onerror=alert(1)>${S}cache${E} | table |`)).toEqual([
      { text: "cache", hit: true },
      { text: " table", hit: false },
    ]);
  });

  it("drops table separators", () => {
    expect(parseSnippet(`| a | b |\n| --- | --- |\n| ${S}c${E} |`)).toEqual([
      { text: "a b ", hit: false },
      { text: "c", hit: true },
    ]);
  });
});
