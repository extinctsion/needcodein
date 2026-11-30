// axe checks on the launch pages (PRD §10), in light and dark themes, signed out and signed in.
// Needs `pnpm build`, a migrated and seeded database (DATABASE_URL) and Chromium.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { randomToken, sha256Hex } from "@/lib/auth/tokens";

const SIGNED_OUT = [
  "/",
  "/@arjun/consistent-hashing-explained",
  "/@arjun",
  "/sign-in",
  "/search?q=hashing",
];
const SIGNED_IN = [
  "/",
  "/write",
  "/@riya",
  "/dashboard",
  "/dashboard/series",
  "/notifications",
  "/settings",
];
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// A session for the seeded writer, made directly in the database: dev login is off in builds.
const token = randomToken();
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });

test.beforeAll(async () => {
  await db.connect();
  const { rowCount } = await db.query(
    `INSERT INTO "Session" (id, "userId", "expiresAt")
     SELECT $1, id, now() + interval '1 hour' FROM "User" WHERE username = 'riya'`,
    [sha256Hex(token)],
  );
  expect(rowCount, "seeded user riya is missing: run pnpm db:seed").toBe(1);
});

test.afterAll(async () => {
  await db.query(`DELETE FROM "Session" WHERE id = $1`, [sha256Hex(token)]);
  await db.end();
});

for (const theme of ["light", "dark"] as const) {
  for (const signedIn of [false, true]) {
    for (const path of signedIn ? SIGNED_IN : SIGNED_OUT) {
      test(`${theme} ${signedIn ? "signed in" : "signed out"} ${path}`, async ({
        page,
        context,
      }) => {
        const cookie = { domain: "localhost", path: "/", secure: true };
        // `next start` runs with NODE_ENV=production, so the session cookie has the __Host- name.
        await context.addCookies([
          { ...cookie, name: "theme", value: theme },
          ...(signedIn ? [{ ...cookie, name: "__Host-needcode_session", value: token }] : []),
        ]);
        await page.goto(path);
        // A redirect (to sign-in, say) would check the wrong page.
        expect(new URL(page.url()).pathname).toBe(path.split("?")[0]);

        const { violations } = await new AxeBuilder({ page })
          .withTags(WCAG_TAGS)
          // Experimental rule. Icon buttons such as the editor's "H" (Heading) and avatars showing
          // initials are labelled on purpose with their full name.
          .disableRules(["label-content-name-mismatch"])
          .analyze();
        expect(
          violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target).join(", ")})`),
        ).toEqual([]);
      });
    }
  }
}
