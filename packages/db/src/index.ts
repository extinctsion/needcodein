// @needcode/db: shared Prisma schema, client and types for needcode.in and admin.needcode.in.
// Server-only. Client components should import enums from "@needcode/db/enums".
export { createPrismaClient, getDb } from "./client";
export { PrismaClient, Prisma } from "./generated/prisma/client";
export type * from "./generated/prisma/models";
export * from "./generated/prisma/enums";
