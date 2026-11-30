# Changelog

All notable changes to `@needcode/db`. Versions follow the rules in [`docs/db-package.md`](../../docs/db-package.md#versioning).

## 0.5.0 - 2026-11-30

Proposed tags, hidden tracks and shared reserved slugs (#94). Migration `20261130120000_proposed_tags_track_published`.

- `Article.proposedTags` (`String[]`, default `[]`): new tag slugs the author asked for. No `Tag` row exists until an admin approves one during review: create the `Tag` and `ArticleTag`, and remove the slug from `proposedTags`. Public queries never read this field.
- `Track.publishedAt` (nullable): null hides the track and its topics from the public site. **The migration sets it to now for every existing track**; tracks created afterwards start hidden unless `publishedAt` is set.
- New entry point `@needcode/db/rules` (also exported from the main entry), safe in client components:
  - `RESERVED_SLUGS`: words no username or track slug may use, including every top-level route of the public site. Moved from `apps/web/lib/username.ts`. The existing track slugs (`system-design`, `dsa-patterns`, `dsa`) are no longer in it, so existing tracks pass the check; the public site still reserves them for usernames.
  - `MAX_ARTICLE_TAGS` (4, approved plus proposed) and `MAX_PROPOSED_TAGS` (2).

## 0.4.1 - 2026-11-30

Schema for series (#38). Migration `20261130090000_series`; every new column is nullable, so existing rows are untouched.

- `Series` model: `authorId` (→ `User`, cascade), `title`, `createdAt`, `updatedAt`. An author's ordered group of their published articles.
- `Article.seriesId` (→ `Series`, set null) and `Article.seriesPosition`, indexed on `(seriesId, seriesPosition)`. Set by the author on the public site; the admin app only reads them.

## 0.4.0 - 2026-11-29

Scheduled publishing (admin #26) and a `featureArticle()` the admin app can call inside its own transaction. Migration `20261129180000_scheduled_publishing`; the new column is nullable, so existing rows are untouched.

- `ArticleStatus.SCHEDULED` and `Article.scheduledFor`, indexed on `(status, scheduledFor)` for the scheduled job. New transitions: `IN_REVIEW → SCHEDULED`, `SCHEDULED → PUBLISHED` and `SCHEDULED → IN_REVIEW`, by a reviewer who isn't the author. See `docs/articles.md`. **Adding the enum value can break an exhaustive `switch` or `Record` on `ArticleStatus`.**
- `featureArticle()` accepts a transaction client and then joins that transaction instead of opening its own.
- `featureArticle()` takes `awardBadge` (default `true`). With `false` it neither looks up nor awards the badge.
- **Behaviour change:** `featureArticle()` now moves the previous featured article to `rankInTopic` 0 and shifts the other ranked alternatives down by one, as the admin app already did.
- `notifyFollowersOfNewArticle(db, { articleId, articleTitle, authorId })`: creates `FOLLOWED_AUTHOR_POSTED` for every follower of the author who is not deleted or banned, in one `createMany`. The admin app calls it once, when an article is first published (not for approved edits). Accepts a transaction client. Returns the count created.

## 0.3.1 - 2026-11-29

- `createNotification(db, { userId, type, payload, actorId? })`: the one way both apps create in-app notifications. `NotificationPayloads` types the payload of every `NotificationType`; skips the notification when `actorId` is the recipient. Accepts a transaction client.
- `featureArticle()` now creates its notifications through it. Payloads are unchanged.

## 0.3.0 - 2026-11-29

Schema for saved reply templates (admin #21) and reviewer assignment (admin #22). Migration `20261129150000_review_assignment_reply_templates`; every new column is nullable, so existing rows are untouched.

- `ReplyTemplate` model: `title`, `body` (Markdown note text), optional `decision` (`ReviewDecision`) to suggest it for one decision, `createdById` (→ `User`, restrict), `createdAt`, `updatedAt`. Shared by all reviewers.
- `Article.assigneeId` / `assignedAt` and `ArticleRevision.assigneeId` / `assignedAt`: the reviewer a submission or edit is assigned to (→ `User`, set null). Indexed on `(assigneeId, status)` for "Assigned to me". Admin-only data: the public site never reads it.
- `NotificationType.REVIEW_ASSIGNED`, sent to the assigned reviewer. Payload: `{ articleId, revisionId: string | null, articleTitle, assignedById }`. **Adding the enum value can break an exhaustive `switch` on `NotificationType`.**

## 0.2.0 - 2026-11-29

**Breaking for the admin app:** new revisions start as `DRAFT`, not `PENDING`. The review queue must list `PENDING` revisions only, or it will show authors' unsent drafts.

- `RevisionStatus.DRAFT`, and `ArticleRevision.updatedAt` and `submittedAt` (migrations `20261129090000_revision_draft_status` and `20261129090100_revision_drafts`). At most one open revision (`DRAFT`, `PENDING` or `CHANGES_REQUESTED`) per article, enforced by a partial unique index. Adding the enum value can break an exhaustive `switch` on `RevisionStatus`.
- `canTransitionArticle()`, `canTransitionRevision()` and the `ARTICLE_TRANSITIONS` / `REVISION_TRANSITIONS` tables: who may move an article or revision between statuses (see `docs/articles.md`). Reviewers can't review their own articles.
- `Topic.searchVector` and `Tag.searchVector` (migration `20261129120000_topic_tag_search`): generated `tsvector` columns with GIN indexes, used by site search. Read-only; Prisma exposes them as `Unsupported`, so nothing changes for consumers.
- `MediaAsset.confirmedAt` (migration `20261128190000_media_asset_confirmed`): null until the server has checked the uploaded file. Only confirmed assets may be used.
- `RateLimit` model (migration `20261128150000_rate_limit`): fixed-window request counters.
- `consumeRateLimit()` and `pruneRateLimits()`: atomic, Postgres-backed rate limiting, usable from both apps.

## 0.1.0 - 2026-11-28

First published version.

- Prisma schema for every MVP model (see `docs/database.md`), with the generated client built in.
- `createPrismaClient()` and `getDb()` (Postgres via `@prisma/adapter-pg`).
- `featureArticle()`: features an article and awards the Featured Author badge in one transaction.
- `readingMinutes()`.
- All enums, also from `@needcode/db/enums` for client components.
