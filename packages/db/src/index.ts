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
export {
  createNotification,
  notifyFollowersOfNewArticle,
  type NotificationInput,
  type NotificationPayloads,
} from "./notifications";
export { readingMinutes } from "./reading-time";
export { MAX_ARTICLE_TAGS, MAX_PROPOSED_TAGS, RESERVED_SLUGS } from "./rules";
export {
  ARTICLE_TRANSITIONS,
  AUTHOR_EDITABLE_ARTICLE_STATUSES,
  AUTHOR_EDITABLE_REVISION_STATUSES,
  OPEN_REVISION_STATUSES,
  REVISION_TRANSITIONS,
  canTransitionArticle,
  canTransitionRevision,
  type TransitionActor,
  type TransitionCheck,
  type TransitionResult,
} from "./article-status";
export {
  consumeRateLimit,
  pruneRateLimits,
  type RateLimitResult,
  type RateLimitRule,
} from "./rate-limit";
// PrismaClient, the Prisma namespace, every enum and the model types (User, Article, ...).
export * from "./generated/prisma/client";
// Input and output types such as UserCreateInput and ArticleWhereInput.
export type * from "./generated/prisma/models";
