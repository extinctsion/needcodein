// @needcode/markdown: the one Markdown renderer for the article page, the editor preview and the
// admin review preview, so all three show exactly the same thing. Server-side (Node).
// The Mermaid helper for the browser is `@needcode/markdown/mermaid`. See docs/markdown.md.
import type { Root } from "hast";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { sanitizeSchema } from "./sanitize-schema";
import {
  callouts,
  codeBlocks,
  headings,
  linksAndImages,
  readingMinutes,
  tables,
  type Heading,
  type LinkOptions,
} from "./transforms";

export { CODE_THEMES, HIGHLIGHT_LIMITS, resolveLanguage } from "./highlight";
export { sanitizeSchema } from "./sanitize-schema";
export { CALLOUTS, type Heading } from "./transforms";

/** Ids the page itself uses. Headings never take them (a duplicate gets `-1`). */
export const DEFAULT_RESERVED_IDS = ["main", "comments", "content", "top"] as const;

export type RenderOptions = LinkOptions & {
  /** Ids headings must not use, because the page around the article uses them. */
  reservedIds?: readonly string[];
};

export type RenderedMarkdown = {
  /** Sanitized HTML, safe to insert. Store it as `Article.bodyHtml`. */
  html: string;
  /** Every heading in order, for the table of contents (filter by `depth` as needed). */
  headings: Heading[];
  readingMinutes: number;
  /** Whether the page needs `@needcode/markdown/mermaid` to draw diagrams. */
  hasMermaid: boolean;
};

// Markdown → HTML tree, then raw HTML parsed into the tree so it is sanitized like the rest.
const parser = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true, clobberPrefix: "" })
  .use(rehypeRaw)
  .use(rehypeSanitize, sanitizeSchema);

const serializer = unified().use(rehypeStringify);

/**
 * Renders a writer's Markdown to sanitized HTML.
 *
 * In Next.js, call it at write time (and store `html` as `Article.bodyHtml`), in a server
 * action, or inside a `"use cache"` function: Shiki reads the clock while tokenizing, which
 * Next.js refuses during prerendering outside a cache scope.
 *
 * Order matters: everything the writer wrote (Markdown and inline HTML) is sanitized first; only
 * then do our own transforms add heading ids, callouts, highlighting and diagram markers.
 */
export async function renderMarkdown(
  markdown: string,
  options: RenderOptions = {},
): Promise<RenderedMarkdown> {
  const tree = (await parser.run(parser.parse(markdown))) as Root;

  const toc = headings(tree, options.reservedIds ?? DEFAULT_RESERVED_IDS);
  callouts(tree);
  linksAndImages(tree, options);
  tables(tree);
  const { hasMermaid } = await codeBlocks(tree);

  return {
    html: serializer.stringify(tree),
    headings: toc,
    readingMinutes: readingMinutes(tree),
    hasMermaid,
  };
}

export { commentSanitizeSchema, renderCommentMarkdown } from "./comment";
