import { describe, expect, it } from "vitest";
import {
  HIT_END as E,
  HIT_START as S,
  parseSearchQuery,
  parseSnippet,
  prefixQuery,
  searchHref,
} from "./query";

describe("parseSearchQuery", () => {
  it("trims, collapses spaces and takes the first value", () => {
    expect(parseSearchQuery({ q: "  fan-out \n  queue " }).q).toBe("fan-out queue");
    expect(parseSearchQuery({ q: ["a", "b"] }).q).toBe("a");
    expect(parseSearchQuery({})).toEqual({ q: "", page: 1 });
    expect(parseSearchQuery({ q: "x".repeat(500) }).q).toHaveLength(200);
  });

  it("clamps the page", () => {
    expect(parseSearchQuery({ q: "a", page: "3" }).page).toBe(3);
    expect(parseSearchQuery({ q: "a", page: "99" }).page).toBe(10);
    expect(parseSearchQuery({ q: "a", page: "x" }).page).toBe(1);
  });
});

describe("searchHref", () => {
  it("encodes the query", () => {
    expect(searchHref("a&b c")).toBe("/search?q=a%26b+c");
    expect(searchHref("")).toBe("/search");
    expect(searchHref("x", 2, "item-21")).toBe("/search?q=x&page=2#item-21");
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

describe("prefixQuery", () => {
  it("keeps only words and makes the last one a prefix", () => {
    expect(prefixQuery("Fan ou")).toBe("fan & ou:*");
    expect(prefixQuery("a' | !b:* & (c)")).toBe("a & b & c:*");
    expect(prefixQuery("  -- ")).toBeNull();
  });
});
