import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./index";

/** Shiki's per-token inline colours make HTML hard to read; strip them for assertions. */
const tokensStripped = (html: string) => html.replace(/<span style="[^"]*">/g, "<span>");

describe("headings", () => {
  it("gives headings ids and anchors, and lists them for the table of contents", async () => {
    const { html, headings } = await renderMarkdown(
      "## Requirements\n\n### Read path\n\n## Fan-out on write",
    );
    expect(headings).toEqual([
      { depth: 2, id: "requirements", text: "Requirements" },
      { depth: 3, id: "read-path", text: "Read path" },
      { depth: 2, id: "fan-out-on-write", text: "Fan-out on write" },
    ]);
    expect(html).toContain(
      '<h2 id="requirements">Requirements<a class="heading-anchor" href="#requirements" aria-label="Link to “Requirements”">#</a></h2>',
    );
  });

  it("moves headings down a level when the writer used #, since the title is the h1", async () => {
    const { html, headings } = await renderMarkdown("# Intro\n\n## Details\n\n###### Deep");
    expect(headings.map((h) => h.depth)).toEqual([2, 3, 6]);
    expect(html).not.toContain("<h1");
  });

  it("keeps ids unique and away from the page's own ids", async () => {
    const { headings } = await renderMarkdown("## Comments\n\n## Summary\n\n## Summary\n\n## !!!", {
      reservedIds: ["comments"],
    });
    expect(headings.map((h) => h.id)).toEqual(["comments-1", "summary", "summary-1", "section"]);
  });

  it("uses the heading's text, not its markup", async () => {
    const { headings } = await renderMarkdown("## The `LRU` *cache* [link](https://x.example)");
    expect(headings[0]).toEqual({ depth: 2, id: "the-lru-cache-link", text: "The LRU cache link" });
  });

  it("links to headings from the body", async () => {
    const { html } = await renderMarkdown("See [requirements](#requirements).\n\n## Requirements");
    expect(html).toContain('<a href="#requirements">requirements</a>');
  });
});

describe("callouts", () => {
  it("turns GitHub alert syntax into callouts", async () => {
    const { html } = await renderMarkdown("> [!WARNING]\n> Hot keys melt caches.");
    expect(html).toBe(
      '<div class="callout callout-warning" role="note"><p class="callout-title"><strong>Warning</strong></p>\n<p>Hot keys melt caches.</p>\n</div>',
    );
  });

  it("takes a custom title from the marker line", async () => {
    const { html } = await renderMarkdown("> [!tip] Interview tip\n> Say it out loud.");
    expect(html).toContain('<p class="callout-title"><strong>Interview tip</strong></p>');
    expect(html).toContain("<p>Say it out loud.</p>");
  });

  it("supports every kind", async () => {
    for (const kind of ["note", "tip", "important", "warning", "caution"]) {
      const { html } = await renderMarkdown(`> [!${kind.toUpperCase()}]\n> x`);
      expect(html).toContain(`callout-${kind}`);
    }
  });

  it("leaves ordinary and unknown blockquotes alone", async () => {
    expect((await renderMarkdown("> Just a quote")).html).toBe(
      "<blockquote>\n<p>Just a quote</p>\n</blockquote>",
    );
    expect((await renderMarkdown("> [!DANGER]\n> x")).html).toContain("<blockquote>");
  });

  it("keeps formatting inside the callout, sanitized", async () => {
    const { html } = await renderMarkdown(
      "> [!NOTE]\n> Use **Redis** <img src=x onerror=alert(1)>",
    );
    expect(html).toContain("<strong>Redis</strong>");
    expect(html).not.toContain("onerror");
  });
});

describe("code", () => {
  it("highlights known languages with both themes as CSS variables", async () => {
    const { html } = await renderMarkdown("```py\ndef f(x):\n    return x\n```");
    expect(html).toMatch(
      /^<pre style="--shiki-light:#[0-9a-fA-F]{6};--shiki-dark:#[0-9a-fA-F]{6};/,
    );
    expect(html).toContain('class="code-block shiki shiki-themes github-dark github-dark-dimmed"');
    expect(html).toContain('data-language="python"');
    expect(html).toContain('tabindex="0"');
    expect(html).toMatch(
      /<span style="--shiki-light:#[0-9a-fA-F]{6};--shiki-dark:#[0-9a-fA-F]{6}">def<\/span>/,
    );
  });

  it("renders unknown or missing languages as plain, escaped text", async () => {
    const { html } = await renderMarkdown("```brainfuck\n<>+-\n```\n\n```\nplain\n```");
    expect(html).toContain(
      '<pre class="code-block" tabindex="0" data-language="brainfuck"><code>&#x3C;>+-\n</code></pre>',
    );
    expect(html).toContain('<pre class="code-block" tabindex="0"><code>plain\n</code></pre>');
  });

  it("renders huge blocks and very long lines without highlighting them", async () => {
    const huge = await renderMarkdown(`\`\`\`js\n${"x = 1;\n".repeat(10_000)}\`\`\``);
    expect(huge.html.startsWith('<pre class="code-block" tabindex="0" data-language="js">')).toBe(
      true,
    );

    const longLine = await renderMarkdown(
      `\`\`\`js\nconst a = 1;\nconst b = "${"y".repeat(2_000)}";\n\`\`\``,
    );
    expect(longLine.html).toContain("shiki");
    expect(longLine.html).toContain("y".repeat(2_000));
  });

  it("marks Mermaid blocks for the browser and keeps the source readable", async () => {
    const { html, hasMermaid } = await renderMarkdown("```mermaid\ngraph LR\n  A --> B\n```");
    expect(hasMermaid).toBe(true);
    expect(html).toBe(
      '<div class="mermaid" data-mermaid="" role="img" aria-label="Diagram"><pre class="mermaid-source"><code>graph LR\n  A --> B</code></pre></div>',
    );
  });

  it("counts code at half weight for reading time", async () => {
    const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");
    expect((await renderMarkdown(words(460))).readingMinutes).toBe(2);
    expect((await renderMarkdown(`\`\`\`\n${words(920)}\n\`\`\``)).readingMinutes).toBe(2);
    expect((await renderMarkdown("")).readingMinutes).toBe(1);
  });
});

describe("GitHub-flavoured Markdown", () => {
  it("renders tables in a scrollable, labelled region", async () => {
    const { html } = await renderMarkdown("| Store | Latency |\n| :-- | --: |\n| Redis | 1 ms |");
    expect(html).toMatch(
      /^<div class="table-wrap" role="region" aria-label="Table" tabindex="0"><table>/,
    );
    expect(html).toContain('<td align="right">1 ms</td>');
  });

  it("renders task lists as read-only checkboxes", async () => {
    const { html } = await renderMarkdown("- [x] shard\n- [ ] replicate");
    expect(html).toContain('<input type="checkbox" checked disabled>');
    expect(html).toContain('<input type="checkbox" disabled>');
  });

  it("renders strikethrough and autolinks", async () => {
    const { html } = await renderMarkdown("~~old~~ https://needcode.in");
    expect(html).toContain("<del>old</del>");
    expect(html).toContain('<a href="https://needcode.in"');
  });

  it("links footnotes to their notes and back", async () => {
    const { html, headings } = await renderMarkdown("Claim[^1].\n\n[^1]: Source.");
    expect(html).toContain('href="#user-content-fn-1" id="user-content-fnref-1"');
    expect(html).toContain('aria-describedby="user-content-footnote-label"');
    expect(html).toContain('<h2 class="sr-only" id="user-content-footnote-label">Footnotes</h2>');
    expect(html).toContain('<li id="user-content-fn-1">');
    expect(html).toContain('href="#user-content-fnref-1"');
    expect(headings).toEqual([]);
  });
});

describe("links and images", () => {
  it("marks links to other sites as user-generated", async () => {
    const { html } = await renderMarkdown(
      "[a](https://example.com) [b](https://needcode.in/x) [c](/x)",
      {
        siteOrigin: "https://needcode.in",
      },
    );
    expect(html).toContain(
      '<a href="https://example.com" rel="nofollow ugc noopener noreferrer">a</a>',
    );
    expect(html).toContain('<a href="https://needcode.in/x">b</a>');
    expect(html).toContain('<a href="/x">c</a>');
  });

  it("lazy-loads images", async () => {
    const { html } = await renderMarkdown("![Cache](https://media.needcode.in/a.png)");
    expect(html).toContain(
      '<img src="https://media.needcode.in/a.png" alt="Cache" loading="lazy" decoding="async">',
    );
  });

  it("turns images from other origins into links when an allowlist is given", async () => {
    const { html } = await renderMarkdown(
      "![ok](https://media.needcode.in/a.png) ![Diagram](https://other.example/b.png)",
      { imageOrigins: ["https://media.needcode.in"] },
    );
    expect(html).toContain('src="https://media.needcode.in/a.png"');
    expect(html).toContain(
      '<a href="https://other.example/b.png" rel="nofollow ugc noopener noreferrer">Image: Diagram</a>',
    );
  });
});

describe("output", () => {
  const sample = [
    "# Design Twitter",
    "Reads outnumber writes **100 to 1**.",
    "> [!TIP] Interview tip\n> Mention the celebrity problem.",
    '```python\ndef fan_out(tweet_id, author_id):\n    for follower in followers(author_id):\n        redis.lpush(f"timeline:{follower}", tweet_id)\n```',
    "```mermaid\ngraph LR; Client-->LB-->Service\n```",
    "| a | b |\n|---|---|\n| 1 | 2 |",
  ].join("\n\n");

  it("is the same every time, so both apps render identical HTML", async () => {
    const first = await renderMarkdown(sample, { siteOrigin: "https://needcode.in" });
    const again = await Promise.all(
      Array.from({ length: 5 }, () =>
        renderMarkdown(sample, { siteOrigin: "https://needcode.in" }),
      ),
    );
    for (const result of again) expect(result).toEqual(first);
  });

  it("matches the reference rendering", async () => {
    const result = await renderMarkdown(sample, { siteOrigin: "https://needcode.in" });
    expect({ ...result, html: tokensStripped(result.html) }).toMatchSnapshot();
    // Full output, colours included: a change here means stored bodyHtml would change too.
    expect(result.html).toMatchSnapshot();
  });
});
