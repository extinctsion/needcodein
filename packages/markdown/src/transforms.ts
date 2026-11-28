import GithubSlugger from "github-slugger";
import type { Element, ElementContent, Root, Text } from "hast";
import { toString } from "hast-util-to-string";
import { h } from "hastscript";
import { visit, SKIP } from "unist-util-visit";
import { canHighlight, highlightCode, resolveLanguage } from "./highlight";

// Trusted transforms. They run on the tree *after* rehype-sanitize, so they may add classes,
// ids and attributes the writer could never add themselves.

export type Heading = { depth: 2 | 3 | 4 | 5 | 6; id: string; text: string };

const HEADING_TAGS = ["h1", "h2", "h3", "h4", "h5", "h6"];

function isElement(node: unknown, tag?: string): node is Element {
  return (
    typeof node === "object" &&
    node !== null &&
    (node as Element).type === "element" &&
    (tag === undefined || (node as Element).tagName === tag)
  );
}

/**
 * Headings: the article title is the page's only `<h1>`, so the body starts at `<h2>`. If the
 * writer used `#`, every heading moves down one level (capped at `<h6>`). Each heading gets a
 * stable id (GitHub-style slug, unique within the article and never one of `reservedIds`) and a
 * visible anchor link. Returns the headings for the table of contents.
 */
export function headings(tree: Root, reservedIds: readonly string[]): Heading[] {
  const found: Element[] = [];
  visit(tree, "element", (node) => {
    // The footnotes section has its own (visually hidden) label: not part of the outline.
    if (node.tagName === "section" && node.properties.dataFootnotes !== undefined) return SKIP;
    if (HEADING_TAGS.includes(node.tagName)) found.push(node);
  });
  const shift = found.some((node) => node.tagName === "h1") ? 1 : 0;

  const slugger = new GithubSlugger();
  for (const id of reservedIds) slugger.slug(id);

  return found.map((node) => {
    const depth = Math.min(6, Number(node.tagName[1]) + shift) as Heading["depth"];
    node.tagName = `h${depth}`;
    const text = toString(node).trim();
    // Headings with no letters or digits ("!!!") still need an id.
    const slug = slugger.slug(text);
    const id = slug && slug !== "-" ? slug : slugger.slug("section");
    node.properties = { ...node.properties, id };
    node.children.push(
      h(
        "a",
        { className: ["heading-anchor"], href: `#${id}`, ariaLabel: `Link to “${text}”` },
        "#",
      ),
    );
    return { depth, id, text };
  });
}

/** Callout kinds, from GitHub's alert syntax (`> [!TIP]`). */
export const CALLOUTS = {
  note: "Note",
  tip: "Tip",
  important: "Important",
  warning: "Warning",
  caution: "Caution",
} as const;

const CALLOUT_MARKER = /^\[!(note|tip|important|warning|caution)\][ \t]*([^\n]*)\n?/i;

/**
 * Callouts: a blockquote starting with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` or
 * `[!CAUTION]` becomes `<div class="callout callout-tip" role="note">` with a bold title.
 * Text after the marker on the same line is a custom title: `> [!TIP] Interview tip`.
 */
export function callouts(tree: Root): void {
  visit(tree, "element", (node) => {
    if (node.tagName !== "blockquote") return;
    const firstParagraph = node.children.find((child) => isElement(child, "p"));
    const firstText = firstParagraph?.children[0];
    if (!firstParagraph || firstText?.type !== "text") return;

    const match = CALLOUT_MARKER.exec(firstText.value);
    if (!match) return;
    const kind = match[1]!.toLowerCase() as keyof typeof CALLOUTS;
    const title = match[2]!.trim() || CALLOUTS[kind];

    firstText.value = firstText.value.slice(match[0].length);
    if (!firstText.value) firstParagraph.children.shift();
    // A marker alone on its line leaves an empty first paragraph (or just a line break).
    const leftover = firstParagraph.children;
    if (leftover.length === 0 || (leftover.length === 1 && isElement(leftover[0], "br"))) {
      node.children.splice(node.children.indexOf(firstParagraph), 1);
    } else if (isElement(leftover[0], "br")) {
      leftover.shift();
    }

    node.tagName = "div";
    node.properties = { className: ["callout", `callout-${kind}`], role: "note" };
    node.children.unshift(h("p", { className: ["callout-title"] }, h("strong", title)));
  });
}

export type LinkOptions = {
  /** Our own origin. Links elsewhere get `rel="nofollow ugc noopener noreferrer"`. */
  siteOrigin?: string;
  /**
   * Origins images may load from (e.g. our R2 bucket). Images elsewhere become plain links, since
   * the Content Security Policy would block them anyway. Leave unset to keep every image.
   */
  imageOrigins?: readonly string[];
};

function originOf(url: string, base?: string): string | undefined {
  try {
    return new URL(url, base ?? "https://relative.invalid").origin;
  } catch {
    return undefined;
  }
}

/**
 * Links: `rel` for user-generated links, and in-page links fixed up. Sanitizing prefixes ids the
 * writer set (and footnote ids) with `user-content-`, so `#fn-1` is pointed at `#user-content-fn-1`
 * when only the prefixed id exists. Heading ids are ours and unprefixed, so `#requirements` works.
 * Images: lazy loading, and the origin allowlist.
 */
export function linksAndImages(tree: Root, options: LinkOptions): void {
  const ids = new Set<string>();
  visit(tree, "element", (node) => {
    if (node.properties.id) ids.add(String(node.properties.id));
  });

  visit(tree, "element", (node, index, parent) => {
    if (node.tagName === "a") {
      const href = String(node.properties.href ?? "");
      // Footnote references point at the (prefixed) footnotes label.
      const describedBy = node.properties.ariaDescribedBy;
      if (describedBy !== undefined) {
        const target = String(describedBy);
        if (!ids.has(target) && ids.has(`user-content-${target}`)) {
          node.properties.ariaDescribedBy = [`user-content-${target}`];
        }
      }
      if (href.startsWith("#")) {
        const target = decodeURIComponent(href.slice(1));
        if (!ids.has(target) && ids.has(`user-content-${target}`)) {
          node.properties.href = `#user-content-${target}`;
        }
        return;
      }
      if (/^https?:/i.test(href) && originOf(href) !== options.siteOrigin) {
        node.properties.rel = ["nofollow", "ugc", "noopener", "noreferrer"];
      }
      return;
    }
    if (node.tagName !== "img") return;

    const src = String(node.properties.src ?? "");
    const origin = originOf(src);
    if (options.imageOrigins && (!origin || !options.imageOrigins.includes(origin))) {
      if (parent && index !== undefined) {
        const alt = String(node.properties.alt ?? "").trim();
        const link = h(
          "a",
          { href: src, rel: ["nofollow", "ugc", "noopener", "noreferrer"] },
          alt ? `Image: ${alt}` : "Image",
        );
        parent.children[index] = src ? link : ({ type: "text", value: alt } satisfies Text);
        return SKIP;
      }
    }
    node.properties.loading = "lazy";
    node.properties.decoding = "async";
  });
}

/** Wide tables scroll inside a labelled, focusable region instead of breaking the layout. */
export function tables(tree: Root): void {
  visit(tree, "element", (node, index, parent) => {
    if (node.tagName !== "table" || !parent || index === undefined) return;
    parent.children[index] = h(
      "div",
      { className: ["table-wrap"], role: "region", ariaLabel: "Table", tabIndex: 0 },
      node,
    );
    return SKIP;
  });
}

/** `language-x` from `<code class="language-x">`. */
function codeLanguage(code: Element): string | undefined {
  const classes = code.properties.className;
  const list = Array.isArray(classes) ? classes : [];
  const name = list.map(String).find((c) => c.startsWith("language-"));
  return name?.slice("language-".length);
}

/**
 * Code blocks. ```mermaid blocks become `<div class="mermaid" data-mermaid>` holding the
 * source as text; `@needcode/markdown/mermaid` draws them in the browser, and without
 * JavaScript readers still see the source. Other blocks are highlighted with Shiki when the
 * language is known, and get `data-language` for a label. Returns whether there was a diagram.
 */
export async function codeBlocks(tree: Root): Promise<{ hasMermaid: boolean }> {
  const jobs: Promise<void>[] = [];
  let hasMermaid = false;

  visit(tree, "element", (node, index, parent) => {
    if (node.tagName !== "pre" || !parent || index === undefined) return;
    const code = node.children.find((child): child is Element => isElement(child, "code"));
    if (!code) return;
    const source = toString(code).replace(/\n$/, "");
    const name = codeLanguage(code);

    if (name?.toLowerCase() === "mermaid") {
      hasMermaid = true;
      parent.children[index] = h(
        "div",
        { className: ["mermaid"], dataMermaid: "", role: "img", ariaLabel: "Diagram" },
        h("pre", { className: ["mermaid-source"] }, h("code", source)),
      );
      return SKIP;
    }

    const language = resolveLanguage(name);
    if (!language || !canHighlight(source)) {
      node.properties = { className: ["code-block"], tabIndex: 0 };
      if (name) node.properties.dataLanguage = name.toLowerCase();
      code.properties = {};
      return SKIP;
    }

    jobs.push(
      highlightCode(source, language).then((pre) => {
        // Shiki sets `class` as one string ("shiki shiki-themes github-dark ...").
        const { class: shikiClass, ...rest } = pre.properties;
        pre.properties = {
          ...rest,
          className: [
            "code-block",
            ...String(shikiClass ?? "")
              .split(/\s+/)
              .filter(Boolean),
          ],
          dataLanguage: language,
        };
        parent.children[index] = pre as ElementContent;
      }),
    );
    return SKIP;
  });

  await Promise.all(jobs);
  return { hasMermaid };
}

const WORDS_PER_MINUTE = 230;

/**
 * Reading time in whole minutes, from the rendered text (so URLs and markup don't count).
 * Code counts at half weight, since readers skim it. At least 1. Same rate as
 * `readingMinutes()` in `@needcode/db`.
 */
export function readingMinutes(tree: Root): number {
  let prose = 0;
  let code = 0;
  const count = (text: string) => text.split(/\s+/).filter(Boolean).length;

  visit(tree, (node) => {
    if (node.type === "element") {
      const element = node as Element;
      if (element.tagName === "pre") {
        code += count(toString(element));
        return SKIP;
      }
      // The "#" anchor added to each heading isn't something anyone reads.
      const classes = element.properties.className;
      if (Array.isArray(classes) && classes.includes("heading-anchor")) return SKIP;
    }
    if (node.type === "text") prose += count((node as Text).value);
  });
  return Math.max(1, Math.round((prose + code / 2) / WORDS_PER_MINUTE));
}
