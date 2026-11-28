import "dotenv/config";
import { defineConfig } from "prisma/config";

// The Prisma CLI (migrate, studio) uses the direct, non-pooled connection.
// The app connects at runtime through DATABASE_URL instead (see src/client.ts).
// `prisma validate` and `prisma generate` need no database, so the URL may be unset in CI.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
  },
});
