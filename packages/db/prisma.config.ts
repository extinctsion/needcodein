import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Read DATABASE_URL / DIRECT_URL from packages/db/.env, or else from the web app's env file,
// so contributors only need one env file. Variables already set in the shell win.
config({ path: [".env", "../../apps/web/.env.local", "../../apps/web/.env"], quiet: true });

// The Prisma CLI (migrate, studio) uses the direct, non-pooled connection.
// The app connects at runtime through DATABASE_URL instead (see src/client.ts).
// `prisma validate` and `prisma generate` need no database, so the URL may be unset in CI.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
  },
});
