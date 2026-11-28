import type { Element } from "hast";
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

// Syntax highlighting with Shiki, on the server. A fixed set of languages and themes so output is
// the same everywhere, and the JavaScript regex engine so no WebAssembly is needed.

/** Theme per site theme. Code blocks are dark in both (docs/design), so both themes are dark. */
export const CODE_THEMES = { light: "github-dark", dark: "github-dark-dimmed" } as const;

/** Languages we highlight, by the name Shiki registers. Anything else renders as plain text. */
const LANGUAGES = {
  bash: () => import("@shikijs/langs/bash"),
  c: () => import("@shikijs/langs/c"),
  cpp: () => import("@shikijs/langs/cpp"),
  csharp: () => import("@shikijs/langs/csharp"),
  css: () => import("@shikijs/langs/css"),
  diff: () => import("@shikijs/langs/diff"),
  docker: () => import("@shikijs/langs/docker"),
  go: () => import("@shikijs/langs/go"),
  graphql: () => import("@shikijs/langs/graphql"),
  html: () => import("@shikijs/langs/html"),
  java: () => import("@shikijs/langs/java"),
  javascript: () => import("@shikijs/langs/javascript"),
  json: () => import("@shikijs/langs/json"),
  jsx: () => import("@shikijs/langs/jsx"),
  kotlin: () => import("@shikijs/langs/kotlin"),
  markdown: () => import("@shikijs/langs/markdown"),
  php: () => import("@shikijs/langs/php"),
  protobuf: () => import("@shikijs/langs/protobuf"),
  python: () => import("@shikijs/langs/python"),
  ruby: () => import("@shikijs/langs/ruby"),
  rust: () => import("@shikijs/langs/rust"),
  scala: () => import("@shikijs/langs/scala"),
  sql: () => import("@shikijs/langs/sql"),
  swift: () => import("@shikijs/langs/swift"),
  toml: () => import("@shikijs/langs/toml"),
  tsx: () => import("@shikijs/langs/tsx"),
  typescript: () => import("@shikijs/langs/typescript"),
  yaml: () => import("@shikijs/langs/yaml"),
} as const;

type Language = keyof typeof LANGUAGES;

/** Common names writers use after the fence, mapped to a language above. */
const ALIASES: Record<string, Language> = {
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  "c++": "cpp",
  "c#": "csharp",
  cs: "csharp",
  dockerfile: "docker",
  golang: "go",
  js: "javascript",
  mjs: "javascript",
  kt: "kotlin",
  md: "markdown",
  proto: "protobuf",
  py: "python",
  rb: "ruby",
  rs: "rust",
  ts: "typescript",
  yml: "yaml",
  xml: "html",
};

/** The language to highlight `name` with, or `undefined` for plain text. */
export function resolveLanguage(name: string | undefined): Language | undefined {
  const key = name?.trim().toLowerCase();
  if (!key) return undefined;
  if (key in LANGUAGES) return key as Language;
  return ALIASES[key];
}

let highlighter: Promise<HighlighterCore> | undefined;

/** One highlighter per process, with every language loaded. */
function getHighlighter(): Promise<HighlighterCore> {
  highlighter ??= createHighlighterCore({
    themes: [import("@shikijs/themes/github-dark"), import("@shikijs/themes/github-dark-dimmed")],
    langs: Object.values(LANGUAGES).map((load) => load()),
    engine: createJavaScriptRegexEngine(),
  }).catch((error: unknown) => {
    highlighter = undefined; // let the next call try again
    throw error;
  });
  return highlighter;
}

/**
 * Bounds on highlighting, so a hostile or huge code block can't tie up the server.
 * Blocks or lines over these limits render as plain text instead, which is also deterministic.
 * The per-line time limit is a last resort: real code tokenizes in well under a millisecond per
 * line, so it never trips in practice, but if it did the output would depend on machine speed.
 */
export const HIGHLIGHT_LIMITS = {
  /** Characters per code block. */
  maxBlockLength: 50_000,
  /** Characters per line. */
  maxLineLength: 1_000,
  /** Milliseconds per line. */
  lineTimeLimitMs: 2_000,
} as const;

/** Whether `code` is small enough to highlight (see `HIGHLIGHT_LIMITS`). */
export function canHighlight(code: string): boolean {
  return code.length <= HIGHLIGHT_LIMITS.maxBlockLength;
}

/**
 * Highlights `code` and returns a `<pre class="shiki">` element. Colours are CSS variables
 * (`--shiki-light`, `--shiki-dark`, and the `-bg` variants) so the site's theme picks one in CSS.
 */
export async function highlightCode(code: string, language: Language): Promise<Element> {
  const shiki = await getHighlighter();
  const root = shiki.codeToHast(code, {
    lang: language,
    themes: CODE_THEMES,
    defaultColor: false,
    tokenizeMaxLineLength: HIGHLIGHT_LIMITS.maxLineLength,
    tokenizeTimeLimit: HIGHLIGHT_LIMITS.lineTimeLimitMs,
  });
  const pre = root.children[0];
  if (!pre || pre.type !== "element") throw new Error("Shiki returned no <pre>");
  return pre;
}
