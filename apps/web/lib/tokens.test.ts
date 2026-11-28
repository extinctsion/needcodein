import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Checks the WCAG AA contrast promise in docs/design/README.md against the real tokens.

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

function tokensIn(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [, name, value] of block.matchAll(/--nc-([\w-]+):\s*(#[0-9a-f]{6})/gi)) {
    out[name!] = value!.toLowerCase();
  }
  return out;
}

function block(selector: string): string {
  const start = css.indexOf(selector);
  if (start === -1) throw new Error(`Missing ${selector} in globals.css`);
  return css.slice(start, css.indexOf("}", start));
}

const light = tokensIn(block(":root {"));
const darkSystem = tokensIn(block(':root:not([data-theme="light"]) {'));
const darkForced = tokensIn(block(':root[data-theme="dark"] {'));

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

// [text, background] pairs the components use.
const pairs: [string, string][] = [
  ["text", "bg"],
  ["text", "surface"],
  ["text", "sunk"],
  ["muted", "bg"],
  ["muted", "surface"],
  ["muted", "sunk"],
  ["accent-text", "bg"],
  ["accent-text", "surface"],
  ["accent-text", "accent-soft"],
  ["accent-text-hover", "surface"],
  ["on-accent", "accent"],
  ["on-accent", "accent-hover"],
  ["on-inverse", "inverse"],
];

describe("design tokens", () => {
  it("defines the same dark tokens for the system setting and the toggle", () => {
    expect(darkSystem).toEqual(darkForced);
  });

  it("defines every token in both themes", () => {
    expect(Object.keys(darkForced).sort()).toEqual(Object.keys(light).sort());
  });

  for (const [name, theme] of [
    ["light", light],
    ["dark", darkForced],
  ] as const) {
    it.each(pairs)(`${name}: %s on %s is at least 4.5:1`, (fg, bg) => {
      expect(contrast(theme[fg]!, theme[bg]!)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
