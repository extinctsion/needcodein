import { describe, expect, it } from "vitest";
import { excerpt } from "./excerpt";

describe("excerpt", () => {
  it("takes the first prose paragraph without Markdown", () => {
    const md = [
      "## Requirements",
      "",
      "```mermaid",
      "flowchart LR",
      "",
      "  A --> B",
      "```",
      "",
      "> [!TIP] Not this",
      "",
      "- nor this",
      "",
      "Reads outnumber **writes** by about _100 to 1_; see [the paper](https://example.com) and `fan_out()`.",
      "",
      "Second paragraph.",
    ].join("\n");
    expect(excerpt(md)).toBe(
      "Reads outnumber writes by about 100 to 1; see the paper and fan_out().",
    );
  });

  it("cuts long text at a word", () => {
    const text = excerpt("word ".repeat(100), 40);
    expect(text.length).toBeLessThanOrEqual(40);
    expect(text).toMatch(/^(word )+word…$/);
  });

  it("is empty when there is no prose", () => {
    expect(excerpt("## Only a heading\n\n```js\ncode\n```")).toBe("");
    expect(excerpt("")).toBe("");
  });

  it("drops HTML tags", () => {
    expect(excerpt("Press <kbd>Ctrl</kbd> <script>x</script>now")).toBe("Press Ctrl xnow");
  });
});
