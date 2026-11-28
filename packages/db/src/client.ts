import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

/**
 * Creates a Prisma client that talks to Postgres through `pg`.
 * At runtime, pass the pooled Neon URL (DATABASE_URL). Local Docker Postgres works the same way.
 */
export function createPrismaClient(connectionString = process.env.DATABASE_URL): PrismaClient {
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Copy .env.example and fill it in.");
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

// One client per process. In development, keep it on globalThis so hot reloads
// do not open a new connection pool on every edit.
const globalForPrisma = globalThis as unknown as { __needcodePrisma?: PrismaClient };

/**
 * Shared client, created on first use so that importing this package never
 * needs a database (for example during `next build` or in unit tests).
 */
export function getDb(): PrismaClient {
  globalForPrisma.__needcodePrisma ??= createPrismaClient();
  return globalForPrisma.__needcodePrisma;
}
