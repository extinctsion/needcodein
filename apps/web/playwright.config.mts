import { defineConfig } from "@playwright/test";

// Accessibility checks against a production build (`pnpm build` first) and a seeded database.
// See docs/accessibility.md.
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.mts",
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "off",
    storageState: "e2e/.auth/writer.json",
  },
  webServer: {
    command: "pnpm start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
