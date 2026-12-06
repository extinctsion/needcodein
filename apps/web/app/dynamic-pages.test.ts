import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// A dynamic page that prerenders only some addresses renders the rest on first visit. On Netlify
// that visit is a prerender, and awaiting params outside <Suspense> then fails with a 500 unless
// the page allows a blocking render. See the comment above `instant` in app/u/[username]/page.tsx.
const appDir = __dirname;
const dynamicPages = readdirSync(appDir, { recursive: true, encoding: "utf8" }).filter(
  (path) => path.includes("[") && path.endsWith("page.tsx"),
);

describe("dynamic pages", () => {
  it("finds the pages to check", () => {
    expect(dynamicPages.length).toBeGreaterThan(0);
  });

  it.each(dynamicPages)("%s allows a blocking first visit if it prerenders some params", (path) => {
    const source = readFileSync(join(appDir, path), "utf8");
    if (source.includes("generateStaticParams")) {
      expect(source).toMatch(/export const instant = false;/);
    }
  });
});
