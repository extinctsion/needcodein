import { parseFeedQuery } from "@/lib/feed/query";
import { routes } from "@/lib/routes";

// The search URL: /search?q=fan-out&page=2. See docs/search.md.

/** Longer queries are cut; websearch_to_tsquery handles anything, this just bounds the work. */
export const MAX_QUERY_LENGTH = 200;

export type SearchQuery = { q: string; page: number };

export function parseSearchQuery(
  params: Record<string, string | string[] | undefined>,
): SearchQuery {
  const q = Array.isArray(params.q) ? params.q[0] : params.q;
  return {
    q: (q ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH),
    // "Load more" works like the feed's: same page size and cap.
    page: parseFeedQuery({ page: params.page }).page,
  };
}

export function searchHref(q: string, page = 1, hash?: string): string {
  if (!q) return routes.search;
  const params = new URLSearchParams({ q });
  if (page > 1) params.set("page", String(page));
  return `${routes.search}?${params}${hash ? `#${hash}` : ""}`;
}

/** Postgres marks matches in snippets with these, so user text can never be mistaken for one. */
export const HIT_START = "\u0001";
export const HIT_END = "\u0002";

export type SnippetPart = { text: string; hit: boolean };

/**
 * Turns a ts_headline fragment of Markdown into plain-text parts, with matches flagged.
 * Rendered as text by React, so nothing in the article body is ever parsed as HTML.
 */
export function parseSnippet(headline: string): SnippetPart[] {
  const text = headline
    .replace(/\r\n?/g, "\n")
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, "") // table separator rows
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/gm, "") // block markers
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1") // images keep their alt text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links keep their text
    .replace(/<[^>]+>/g, "")
    .replace(/\*\*|__|~~|[`*|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const parts: SnippetPart[] = [];
  for (const [i, chunk] of text.split(new RegExp(`[${HIT_START}${HIT_END}]`)).entries()) {
    // Odd chunks sit between a start and an end marker.
    if (chunk) parts.push({ text: chunk, hit: i % 2 === 1 });
  }
  return parts;
}

/**
 * A prefix query for suggestions while typing: "fan ou" → "fan & ou:*". Only letters and digits
 * reach to_tsquery, so its syntax can't be injected. Null when there's nothing to search for.
 */
export function prefixQuery(q: string): string | null {
  const words = q
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.slice(0, 8);
  return words ? `${words.join(" & ")}:*` : null;
}
