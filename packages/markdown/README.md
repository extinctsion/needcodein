# @needcode/markdown

The Markdown renderer shared by needcode.in (article page, editor preview) and admin.needcode.in (review preview), so they render identical HTML. Full docs: [`docs/markdown.md`](../../docs/markdown.md).

```ts
import { renderMarkdown } from "@needcode/markdown";

const { html, headings, readingMinutes, hasMermaid } = await renderMarkdown(body, {
  siteOrigin: "https://needcode.in",
  imageOrigins: ["https://media.needcode.in"],
});
```

```ts
// In the browser, after the HTML is on the page (only when hasMermaid is true):
import { renderMermaidDiagrams } from "@needcode/markdown/mermaid";
await renderMermaidDiagrams(articleElement, "dark");
```
