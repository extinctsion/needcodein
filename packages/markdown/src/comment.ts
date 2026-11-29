import type { Element, ElementContent, Root } from "hast";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified, type Processor } from "unified";
import { visit } from "unist-util-visit";
import { linksAndImages, type LinkOptions } from "./transforms";

// Markdown-lite for comments (PRD §5.6): bold, italic, inline code and links. Nothing else.

/**
 * Block syntax, images and raw HTML are switched off in the parser, so `# x`, `- x`, `> x` and
 * `<b>` stay literal text instead of being parsed and then stripped.
 */
const DISABLED_CONSTRUCTS = [
  "blockQuote",
  "codeFenced",
  "codeIndented",
  "definition",
  "headingAtx",
  "htmlFlow",
  "htmlText",
  "labelStartImage",
  "list",
  "setextUnderline",
  "thematicBreak",
];

function remarkLite(this: Processor) {
  const data = this.data() as { micromarkExtensions?: unknown[] };
  (data.micromarkExtensions ??= []).push({ disable: { null: DISABLED_CONSTRUCTS } });
}

/** A single newline in a comment is a line break, as people expect from a comment box. */
function lineBreaks(tree: Root): void {
  visit(tree, "element", (node: Element) => {
    if (node.tagName !== "p") return;
    node.children = node.children.flatMap((child): ElementContent[] => {
      if (child.type !== "text" || !child.value.includes("\n")) return [child];
      return child.value.split("\n").flatMap((value, i): ElementContent[] => {
        const text: ElementContent = { type: "text", value };
        return i === 0
          ? [text]
          : [{ type: "element", tagName: "br", properties: {}, children: [] }, text];
      });
    });
  });
}

/** Belt and braces: even if a construct slipped through the parser, only these tags survive. */
export const commentSanitizeSchema = {
  tagNames: ["p", "br", "strong", "em", "code", "a"],
  attributes: { a: ["href"] },
  protocols: { href: ["http", "https", "mailto"] },
  strip: ["script", "style"],
  clobberPrefix: "user-content-",
};

const parser = unified()
  .use(remarkParse)
  .use(remarkLite)
  .use(remarkRehype)
  .use(rehypeSanitize, commentSanitizeSchema);

const serializer = unified().use(rehypeStringify);

/**
 * Renders a comment to sanitized HTML for `<MarkdownBody>`. Synchronous work only (no Shiki),
 * so it is cheap enough to run on every read.
 */
export function renderCommentMarkdown(markdown: string, options: LinkOptions = {}): string {
  const tree = parser.runSync(parser.parse(markdown)) as Root;
  linksAndImages(tree, options);
  lineBreaks(tree);
  return serializer.stringify(tree);
}
