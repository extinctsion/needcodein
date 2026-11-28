import { describe, expect, it } from "vitest";
import {
  altFromFileName,
  applyEdit,
  formatEdit,
  imageMarkdown,
  insertBlock,
  type FormatAction,
} from "./format";

/**
 * Runs an action on text with the selection marked by `[` and `]` (or a single `|` for a
 * cursor), and returns the result marked the same way.
 */
function run(action: FormatAction, marked: string): string {
  const cursor = marked.indexOf("|");
  let text: string;
  let start: number;
  let end: number;
  if (cursor !== -1) {
    text = marked.replace("|", "");
    start = end = cursor;
  } else {
    start = marked.indexOf("[");
    end = marked.indexOf("]") - 1;
    text = marked.replace("[", "").replace("]", "");
  }
  const edit = formatEdit(action, text, { start, end });
  const result = applyEdit(text, edit);
  const { start: s, end: e } = edit.selection;
  return s === e
    ? result.slice(0, s) + "|" + result.slice(s)
    : result.slice(0, s) + "[" + result.slice(s, e) + "]" + result.slice(e);
}

describe("bold and italic", () => {
  it("wraps the selection and keeps it selected", () => {
    expect(run("bold", "a [word] b")).toBe("a **[word]** b");
    expect(run("italic", "a [word] b")).toBe("a _[word]_ b");
  });

  it("keeps spaces outside the markers", () => {
    expect(run("bold", "a[ word ]b")).toBe("a **[word]** b");
  });

  it("inserts a placeholder with no selection", () => {
    expect(run("bold", "a |b")).toBe("a **[bold text]**b");
  });

  it("unwraps when already wrapped (markers inside or outside the selection)", () => {
    expect(run("bold", "a [**word**] b")).toBe("a [word] b");
    expect(run("bold", "a **[word]** b")).toBe("a [word] b");
    expect(run("italic", "a _[word]_ b")).toBe("a [word] b");
  });
});

describe("heading", () => {
  it("adds ## to the line, wherever the cursor is", () => {
    expect(run("heading", "one\ntw|o\nthree")).toBe("one\n[## two]\nthree");
  });

  it("replaces other heading levels", () => {
    expect(run("heading", "### Ti|tle")).toBe("[## Title]");
  });

  it("removes ## when every selected line has it", () => {
    expect(run("heading", "[## a\n## b]")).toBe("[a\nb]");
  });

  it("puts the cursor after the marker on an empty line", () => {
    expect(run("heading", "a\n|\nb")).toBe("a\n## |\nb");
  });
});

describe("link", () => {
  it("uses the selection as the label and selects the URL", () => {
    // Marked: the label is "docs", and the selection is the URL.
    expect(run("link", "see [docs] now")).toBe("see [docs]([https://]) now");
  });

  it("uses a selected URL as the target and selects the label", () => {
    expect(run("link", "[https://example.com]")).toBe("[[link text]](https://example.com)");
  });

  it("selects the label placeholder with no selection", () => {
    expect(run("link", "|")).toBe("[[link text]](https://)");
  });
});

describe("code", () => {
  it("wraps a selection within a line in backticks", () => {
    expect(run("code", "call [map()] here")).toBe("call `[map()]` here");
  });

  it("makes a fenced block from several lines", () => {
    expect(run("code", "text\n[a\nb]")).toBe("text\n\n```|\na\nb\n```");
  });

  it("inserts an empty fenced block on its own lines", () => {
    expect(run("code", "para|")).toBe("para\n\n```\n[code]\n```");
  });
});

describe("mermaid", () => {
  it("inserts a diagram with the template selected", () => {
    const result = run("mermaid", "intro|\nmore");
    expect(result).toBe(
      "intro\n\n```mermaid\n[flowchart LR\n  A[Client] --> B[Service] --> C[(Database)]]\n```\n\nmore",
    );
  });
});

describe("insertBlock", () => {
  it("adds blank lines only where needed", () => {
    const text = "a\n\nb";
    const edit = insertBlock(text, { start: 3, end: 3 }, "X", { offset: 1, length: 0 });
    expect(applyEdit(text, edit)).toBe("a\n\nX\n\nb");
    expect(
      applyEdit("", insertBlock("", { start: 0, end: 0 }, "X", { offset: 0, length: 0 })),
    ).toBe("X");
  });
});

describe("images", () => {
  it("makes alt text from file names", () => {
    expect(altFromFileName("fan-out_diagram.png")).toBe("fan out diagram");
    expect(altFromFileName("[evil](x).jpg")).toBe("evilx");
    expect(altFromFileName(".png")).toBe("image");
  });

  it("can't be broken out of", () => {
    expect(imageMarkdown("a]b", "https://media.example/images/x (1).png")).toBe(
      "![ab](https://media.example/images/x%20%281%29.png)",
    );
  });
});
