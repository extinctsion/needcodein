import type { Element } from "hast";
import rehypeParse from "rehype-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { describe, expect, it } from "vitest";
import { renderCommentMarkdown, renderMarkdown } from "./index";

// XSS payloads: Markdown and raw HTML. Each must render with no way to run script.
// Sources: OWASP XSS filter evasion cheat sheet, plus Markdown-specific tricks.
const PAYLOADS: Record<string, string> = {
  "script tag": "<script>alert(1)</script>",
  "script, mixed case": "<ScRiPt>alert(1)</sCrIpT>",
  "script split across lines": "<script\n>alert(1)</script\n>",
  "img onerror": '<img src="x" onerror="alert(1)">',
  "img onerror, no quotes": "<img src=x onerror=alert(1)>",
  "svg onload": "<svg onload=alert(1)><circle r=1 /></svg>",
  "svg script": "<svg><script>alert(1)</script></svg>",
  "math href": '<math><mtext><a href="javascript:alert(1)">x</a></mtext></math>',
  iframe: '<iframe src="https://evil.example"></iframe>',
  "iframe srcdoc": '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  object: '<object data="https://evil.example/x.swf"></object>',
  embed: '<embed src="https://evil.example/x.swf">',
  "body onload": "<body onload=alert(1)>",
  "details ontoggle": "<details open ontoggle=alert(1)><summary>x</summary></details>",
  "a onclick": '<a href="#" onclick="alert(1)">x</a>',
  "a onmouseover": '<a onmouseover="alert(1)">x</a>',
  "div style expression": '<div style="background:url(javascript:alert(1))">x</div>',
  "style tag": "<style>body{background:url(javascript:alert(1))}</style>",
  "link stylesheet": '<link rel="stylesheet" href="https://evil.example/x.css">',
  "meta refresh": '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
  "base href": '<base href="https://evil.example/">',
  form: '<form action="https://evil.example"><input name="password"><button>Go</button></form>',
  "input autofocus onfocus": "<input autofocus onfocus=alert(1)>",
  "textarea breakout": "<textarea></textarea><script>alert(1)</script>",
  "html a javascript:": '<a href="javascript:alert(1)">x</a>',
  "html a javascript:, entity encoded": '<a href="&#106;avascript:alert(1)">x</a>',
  "html a javascript:, tab inside": '<a href="java\tscript:alert(1)">x</a>',
  "html a vbscript:": '<a href="vbscript:msgbox(1)">x</a>',
  "html a data:": '<a href="data:text/html,<script>alert(1)</script>">x</a>',
  "markdown link javascript:": "[x](javascript:alert(1))",
  "markdown link javascript:, upper case": "[x](JAVASCRIPT:alert(1))",
  "markdown link javascript:, encoded": "[x](javascript&#58;alert(1))",
  "markdown link with spaces": "[x]( javascript:alert(1) )",
  "markdown link data:": "[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)",
  "markdown reference link javascript:": "[x][1]\n\n[1]: javascript:alert(1)",
  "markdown autolink javascript:": "<javascript:alert(1)>",
  "markdown image javascript:": "![x](javascript:alert(1))",
  "markdown image onerror in title": '![x](https://x.example/a.png "a\\" onerror=\\"alert(1)")',
  "img data: src": '<img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+">',
  "img http src (mixed content)": '<img src="http://insecure.example/a.png">',
  "id clobbering": '<img id="main" name="cookie" src="https://x.example/a.png">',
  "class injection": '<p class="callout callout-tip">fake callout</p>',
  "fake mermaid marker": '<div data-mermaid="" class="mermaid">graph LR; A-->B</div>',
  "code class breakout": '<code class="language-js&quot; onmouseover=&quot;alert(1)">x</code>',
  "noscript mutation": '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
  template: "<template><script>alert(1)</script></template>",
  "comment trick": "<!--><script>alert(1)</script>-->",
  "unclosed tag": '<img src="x" onerror="alert(1)"',
  "html in code span": "`<script>alert(1)</script>`",
  "html in fenced code": "```html\n<script>alert(1)</script>\n```",
  "html in mermaid": "```mermaid\ngraph LR; A[<img src=x onerror=alert(1)>]-->B\n```",
};

const ACTIVE_ELEMENTS = new Set([
  "script",
  "iframe",
  "frame",
  "object",
  "embed",
  "style",
  "link",
  "meta",
  "base",
  "form",
  "svg",
  "math",
  "template",
  "noscript",
  "textarea",
  "button",
  "select",
  "frameset",
  "applet",
]);
const URL_ATTRIBUTES = ["href", "src", "action", "formAction", "data", "cite", "poster", "srcSet"];

/**
 * Parses the rendered HTML the way a browser would and lists anything that could run script or
 * load active content. Text and attribute *values* that merely contain "<script>" are fine.
 */
function dangers(html: string): string[] {
  const found: string[] = [];
  const tree = unified().use(rehypeParse, { fragment: true }).parse(html);
  visit(tree, "element", (node: Element) => {
    if (ACTIVE_ELEMENTS.has(node.tagName)) found.push(`<${node.tagName}>`);
    for (const [name, value] of Object.entries(node.properties)) {
      if (/^on/i.test(name)) found.push(`${node.tagName}[${name}]`);
      if (URL_ATTRIBUTES.includes(name) && /^\s*(javascript|vbscript|data):/i.test(String(value))) {
        found.push(`${node.tagName}[${name}=${String(value)}]`);
      }
      // Only Shiki's own colour variables, on highlighted code, may carry a style.
      if (name === "style" && !/^(--shiki-[\w-]+:#[0-9a-f]{6};?)+$/i.test(String(value))) {
        found.push(`${node.tagName}[style]`);
      }
    }
  });
  return found;
}

/** Every tag name in the HTML. */
function tagsIn(html: string): string[] {
  const tags: string[] = [];
  visit(unified().use(rehypeParse, { fragment: true }).parse(html), "element", (node: Element) => {
    tags.push(node.tagName);
  });
  return tags;
}
const COMMENT_TAGS = new Set(["p", "br", "strong", "em", "code", "a"]);

describe("sanitizing", () => {
  it.each(Object.entries(PAYLOADS))("neutralises %s", async (_name, payload) => {
    const { html } = await renderMarkdown(payload);
    expect(dangers(html)).toEqual([]);
  });

  it.each(Object.entries(PAYLOADS))("neutralises %s in a comment", (_name, payload) => {
    const html = renderCommentMarkdown(payload);
    expect(dangers(html)).toEqual([]);
    expect(tagsIn(html).filter((tag) => !COMMENT_TAGS.has(tag))).toEqual([]);
  });

  it("catches a dangerous payload (the checker itself works)", () => {
    expect(
      dangers('<p><img src=x onerror=alert(1)><a href="javascript:x">a</a><script></script></p>'),
    ).toEqual(["img[onError]", "a[href=javascript:x]", "<script>"]);
  });

  it("escapes HTML inside code instead of running it", async () => {
    const { html } = await renderMarkdown("`<script>alert(1)</script>`");
    expect(html).toBe("<p><code>&#x3C;script>alert(1)&#x3C;/script></code></p>");
  });

  it("prefixes writer ids so they can't clobber the page", async () => {
    const { html } = await renderMarkdown(
      '<a id="main">x</a> <img id="comments" src="https://x.example/a.png">',
    );
    expect(html).toContain('<a id="user-content-main">');
    expect(html).toContain('id="user-content-comments"');
  });

  it("drops classes and data attributes the writer adds", async () => {
    const { html, hasMermaid } = await renderMarkdown(PAYLOADS["fake mermaid marker"]!);
    expect(html).not.toContain("data-mermaid");
    expect(html).not.toContain("class=");
    expect(hasMermaid).toBe(false);
    expect((await renderMarkdown(PAYLOADS["class injection"]!)).html).toBe("<p>fake callout</p>");
  });

  it("keeps https images and safe links", async () => {
    const { html } = await renderMarkdown(
      "[docs](https://example.com) [mail](mailto:a@example.com) ![a](https://x.example/a.png)",
    );
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('href="mailto:a@example.com"');
    expect(html).toContain('src="https://x.example/a.png"');
  });

  it("keeps the harmless HTML writers use", async () => {
    const { html } = await renderMarkdown(
      "<details><summary>Hint</summary>Use a heap.</details> <kbd>Ctrl</kbd> H<sub>2</sub>O x<sup>2</sup> <mark>key</mark>",
    );
    for (const tag of ["details", "summary", "kbd", "sub", "sup", "mark"]) {
      expect(html).toContain(`<${tag}>`);
    }
  });
});
