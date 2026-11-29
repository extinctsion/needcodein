import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Launch pages (issue #35), using seeded data (packages/db/prisma/seed.ts).
const signedIn = [
  { name: "home", path: "/" },
  { name: "article", path: "/@riya/design-twitter-timelines-fan-out" },
  { name: "profile", path: "/@riya" },
  { name: "track", path: "/system-design" },
  { name: "topic", path: "/dsa-patterns/sliding-window" },
  { name: "search", path: "/search?q=twitter" },
  { name: "editor", path: "/write" },
  { name: "dashboard", path: "/dashboard" },
  { name: "notifications", path: "/notifications" },
  { name: "settings", path: "/settings" },
];
const signedOut = [
  { name: "home", path: "/" },
  { name: "article", path: "/@riya/design-twitter-timelines-fan-out" },
  { name: "sign-in", path: "/sign-in" },
];

async function expectNoViolations(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status(), `${path} should load`).toBe(200);
  // goto follows redirects: make sure we didn't land on sign-in instead (e.g. a lost session).
  expect(new URL(page.url()).pathname).toBe(new URL(path, page.url()).pathname);
  // Mermaid and other client widgets render after hydration.
  await page.waitForLoadState("networkidle");

  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const summary = violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    targets: v.nodes.map((n) => n.target.join(" ")),
  }));
  expect(summary, JSON.stringify(summary, null, 2)).toEqual([]);
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`${theme} theme`, () => {
    test.use({ colorScheme: theme });

    test.describe("signed in", () => {
      for (const { name, path } of signedIn) {
        test(`${name} has no WCAG 2.2 AA violations`, ({ page }) => expectNoViolations(page, path));
      }
    });

    test.describe("signed out", () => {
      test.use({ storageState: { cookies: [], origins: [] } });
      for (const { name, path } of signedOut) {
        test(`${name} has no WCAG 2.2 AA violations`, ({ page }) => expectNoViolations(page, path));
      }
    });
  });
}
