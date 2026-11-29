import { describe, expect, it } from "vitest";
import { renderCommentMarkdown } from "./index";

describe("renderCommentMarkdown", () => {
  it("keeps bold, italic, code and links", () => {
    expect(
      renderCommentMarkdown("**b** _i_ `c` [l](https://x.example)", {
        siteOrigin: "https://needcode.in",
      }),
    ).toBe(
      '<p><strong>b</strong> <em>i</em> <code>c</code> <a href="https://x.example" rel="nofollow ugc noopener noreferrer">l</a></p>',
    );
  });

  it("leaves block syntax, images and raw HTML as text", () => {
    expect(
      renderCommentMarkdown("# Title\n- item\n> quote\n![alt](https://x.example/a.png)\n<b>x</b>"),
    ).toBe(
      '<p># Title<br>- item<br>> quote<br>!<a href="https://x.example/a.png" rel="nofollow ugc noopener noreferrer">alt</a><br>&#x3C;b>x&#x3C;/b></p>',
    );
  });

  it("turns single newlines into line breaks and blank lines into paragraphs", () => {
    expect(renderCommentMarkdown("one\ntwo\n\nthree")).toBe("<p>one<br>two</p>\n<p>three</p>");
  });

  it("drops javascript: links", () => {
    expect(renderCommentMarkdown("[x](javascript:alert(1))")).toBe("<p><a>x</a></p>");
  });
});
