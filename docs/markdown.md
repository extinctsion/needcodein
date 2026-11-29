# Markdown rendering

Articles are written in Markdown and rendered by **`@needcode/markdown`** (`packages/markdown`). The article page, the editor preview and the admin review preview all use it, so the three always show the same thing. PRD §5.3 and §8.1.

## Using it

On the server:

```ts
import { renderMarkdown } from "@needcode/markdown";

const { html, headings, readingMinutes, hasMermaid } = await renderMarkdown(article.bodyMarkdown, {
  siteOrigin: siteUrl().origin, // links elsewhere get rel="nofollow ugc noopener noreferrer"
  imageOrigins: [mediaOrigin], // optional: images elsewhere become links (the CSP blocks them anyway)
});
```

| Field | What it is |
| --- | --- |
| `html` | Sanitized HTML. The admin app stores it as `Article.bodyHtml` when an article is published or a revision approved; the public article page renders inside its cache instead ([`article-page.md`](article-page.md)). |
| `headings` | `{ depth, id, text }` for every heading, in order, for the table of contents. |
| `readingMinutes` | Words in the rendered text at 230 a minute, code at half weight, at least 1. Store it as `Article.readingMinutes`. |
| `hasMermaid` | Whether the page has diagrams to draw in the browser. |

In the web app, show it with `<MarkdownBody html={html} hasMermaid={hasMermaid} />` from `components/markdown`. It is styled by `app/markdown.css` and works in server and client components. When `hasMermaid` is true it loads Mermaid in the browser and redraws diagrams when the theme or the HTML changes. **This is the only place rendered Markdown is inserted as HTML.**

**Next.js prerendering:** Shiki reads the clock while it tokenizes, and Next.js 16 refuses that while prerendering. Render at write time (store `bodyHtml`), in a server action (the editor preview), or inside a `"use cache"` function. Don't call `renderMarkdown()` straight from a prerendered page.

## What writers can use

- GitHub-flavoured Markdown: headings, emphasis, lists, task lists (read-only checkboxes), tables, strikethrough, autolinks, footnotes, images.
- **Callouts**, in GitHub's syntax. Text after the marker is a custom title:

  ```md
  > [!TIP] Interview tip
  > Say the celebrity problem out loud.
  ```

  Kinds: `NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`.

- **Code blocks** with a language after the fence are highlighted by Shiki: bash, C, C++, C#, CSS, diff, Dockerfile, Go, GraphQL, HTML, Java, JavaScript, JSON, JSX, Kotlin, Markdown, PHP, Protocol Buffers, Python, Ruby, Rust, Scala, SQL, Swift, TOML, TSX, TypeScript and YAML, plus common aliases (`js`, `py`, `sh`, `yml`...). Other languages render as plain text.
- **Mermaid diagrams** in ```` ```mermaid ```` blocks.
- A little raw HTML: `<details>`/`<summary>`, `<kbd>`, `<sub>`, `<sup>`, `<mark>`, and other harmless formatting tags.

Headings start at `<h2>`, since the article title is the page's `<h1>`. If the writer used `#`, every heading moves down a level. Each heading gets a GitHub-style id (`## Fan-out on write` → `#fan-out-on-write`) and a `#` anchor link.

## Comments

Comments use **`renderCommentMarkdown(markdown, { siteOrigin })`**, which returns an HTML string for `<MarkdownBody className="comment-body">`. It is Markdown-lite (PRD §5.6): **bold**, _italic_, `inline code` and links (`[text](https://…)` or `<https://…>`), and a single newline is a line break. Headings, lists, quotes, code blocks, images and raw HTML are switched off in the parser, so they show as the literal text the person typed. The output then goes through its own sanitizer allowlist (`commentSanitizeSchema`: `p`, `br`, `strong`, `em`, `code`, `a[href]`; `http`, `https` and `mailto` links only) and gets the same `rel="nofollow ugc noopener noreferrer"` on outside links. It does no highlighting, so it is synchronous and cheap enough to run on every read. The XSS payloads in `src/sanitize.test.ts` run through it too.

Bare URLs aren't linked (that needs GFM, which also brings tables and footnotes). Add the GFM autolink extension on its own if people ask for it.

## Security

Everything the writer wrote, Markdown and raw HTML alike, goes through **rehype-sanitize** with a strict allowlist (`packages/markdown/src/sanitize-schema.ts`, based on GitHub's):

- No `<script>`, `<style>`, `<iframe>`, `<object>`, `<embed>`, `<form>`, `<svg>`, `<math>` or other active content. These are removed together with their contents.
- No event handlers (`on*`), no `style`, and no `class` except `language-*` on code.
- Links: `http`, `https` and `mailto` only, so no `javascript:`, `vbscript:` or `data:`. Images: `https` only.
- Ids the writer sets (and footnote ids) get a `user-content-` prefix, so they can't clobber the page's own elements. In-page links are rewritten to match.

**Only after sanitizing** do our own transforms run: heading ids and anchors, callouts, table wrappers, link `rel`, image loading, Shiki highlighting and Mermaid markers. They are trusted code, so the writer can never produce those classes or attributes themselves. For example, a `<div data-mermaid>` in the Markdown is stripped.

`src/sanitize.test.ts` runs about 50 XSS payloads (script variants, event handlers, `javascript:` in every form, SVG/MathML, mutation tricks, Markdown-specific vectors). It parses the output the way a browser would and fails on any active element, event handler, dangerous URL or style. Add a payload there whenever a new trick turns up.

Mermaid runs in the browser with `securityLevel: "strict"`: no HTML labels, no click callbacks, and its SVG is sanitized by DOMPurify. If a diagram fails to parse, its source stays visible.

Highlighting is bounded, so a hostile code block can't tie up the server: blocks over 50,000 characters render as plain text, lines over 1,000 characters aren't tokenized, and each line has a 2 s time limit (`HIGHLIGHT_LIMITS`).

The page's [Content Security Policy](security.md#content-security-policy) is the second layer.

## Same HTML in both apps

- Every dependency is pinned to an exact version, so both apps resolve the same parser, sanitizer and grammars. `pack:check` fails on a version range.
- A fixed set of languages and themes, and Shiki's JavaScript regex engine (no WebAssembly), so output doesn't depend on the platform.
- Snapshot tests (`src/__snapshots__`) pin the exact output. **If a snapshot changes, the rendered HTML changed**: bump the version and note it in `CHANGELOG.md`. Stored `bodyHtml` is only refreshed when an article is re-rendered.
- `pnpm --filter @needcode/markdown pack:check` builds the package as published and checks that the bundle renders byte-identical output to the source. CI runs it on every pull request.

## Code colours

Code blocks are dark in both site themes (see `docs/design/`). Shiki writes two colours per token as CSS variables, `--shiki-light` (theme `github-dark`) and `--shiki-dark` (`github-dark-dimmed`). `app/markdown.css` picks one to follow the site theme. To change themes, edit `CODE_THEMES` in `src/highlight.ts`. That changes the output, so it's a version bump.

## Publishing (admin app)

Like `@needcode/db` ([`db-package.md`](db-package.md)): GitHub Packages, published as **`@extinctsion/needcode-markdown`** and installed under the `@needcode/markdown` name.

1. Bump `version` in `packages/markdown/package.json` and add a `## <version> - <date>` section to its `CHANGELOG.md`.
2. Merge, then tag the merge commit: `git tag markdown-v0.1.0 && git push origin markdown-v0.1.0`. `.github/workflows/release-markdown.yml` tests, checks and publishes.
3. In the admin repo (with the same `.npmrc` as for `@needcode/db`):

   ```bash
   pnpm add @needcode/markdown@npm:@extinctsion/needcode-markdown@0.1.0
   ```

   For diagrams in the review preview, also install `mermaid@12.3.0` (an optional peer dependency) and call `renderMermaidDiagrams(element, theme)` from `@needcode/markdown/mermaid`. Copy `apps/web/app/markdown.css` for the same styles.

Versioning follows [`db-package.md`](db-package.md#versioning), plus one rule: **any change to the rendered HTML is at least a minor bump** (patch before 1.0).

## Not done yet

- Comments use "Markdown-lite" (bold, italic, code, links; PRD §5.6). That needs a second, smaller allowlist, which will come with comments (#24).
- `readingMinutes()` in `@needcode/db` (used by the seed) counts raw Markdown. The renderer's count is more accurate. Once articles are rendered on publish, the seed can switch and the old helper can go.
