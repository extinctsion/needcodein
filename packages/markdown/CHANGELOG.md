# Changelog

All notable changes to `@needcode/markdown`. Versions follow the same rules as `@needcode/db` ([`docs/db-package.md`](../../docs/db-package.md#versioning)). **Any change to the rendered HTML is at least a minor bump** (patch before 1.0), because stored `bodyHtml` would no longer match a fresh render.

## Unreleased

- `renderCommentMarkdown()`: Markdown-lite for comments (bold, italic, inline code, links; single newlines become line breaks). Block syntax, images and raw HTML stay literal text. `renderMarkdown()` output is unchanged.

## 0.1.0 - 2026-11-28

First version.

- `renderMarkdown()`: GitHub-flavoured Markdown to sanitized HTML, with heading ids and anchors, callouts, tables, task lists, footnotes and Shiki highlighting (light and dark as CSS variables). Returns the headings and reading time.
- `@needcode/markdown/mermaid`: `renderMermaidDiagrams()` draws Mermaid blocks in the browser in strict security mode.
