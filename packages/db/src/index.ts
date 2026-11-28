// @needcode/db: shared Prisma schema, client and types for needcode.in and admin.needcode.in.
// Server-only. Client components should import enums from "@needcode/db/enums".
export { createPrismaClient, getDb } from "./client";
export {
  featureArticle,
  FeatureArticleError,
  FEATURED_AUTHOR_BADGE,
  type FeatureArticleInput,
  type FeatureArticleResult,
} from "./featuring";
export { readingMinutes } from "./reading-time";
export { PrismaClient, Prisma } from "./generated/prisma/client";
export type * from "./generated/prisma/models";
export * from "./generated/prisma/enums";
