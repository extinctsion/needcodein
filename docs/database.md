# Database

The schema lives in [`packages/db/prisma/schema.prisma`](../packages/db/prisma/schema.prisma) and is shared with the admin app through `@needcode/db`. **This repo owns the schema and its migrations**: change it here first, then bump the version in the admin repo.

- **Prisma 7** with the `prisma-client` generator. The client is generated into `packages/db/src/generated/` (git-ignored) on `pnpm install`, or by running `pnpm db:generate`.
- **Runtime:** the app connects through `DATABASE_URL` (Neon's pooled URL) using the `pg` driver adapter. Use `getDb()` from `@needcode/db`.
- **Migrations:** the Prisma CLI uses `DIRECT_URL` (non-pooled), set in `packages/db/prisma.config.ts`.
- **Shared helpers:** `featureArticle()` (see Badges below) and `readingMinutes()`, so both apps compute the same values.
- **Local setup and seed data:** see [`local-setup.md`](local-setup.md).
- **Publishing, versioning and installing it in the admin repo:** see [`db-package.md`](db-package.md).

## Working with the schema

```bash
pnpm db:migrate --name <change>   # create and apply a migration locally
pnpm db:deploy                    # apply pending migrations (CI / production)
pnpm db:validate                  # check the schema
```

CI applies every migration to an empty Postgres, fails if the result differs from `schema.prisma`, seeds twice and runs the database tests.

Prisma cannot express everything we need, so some SQL in migrations is written by hand. **Keep these when editing or squashing migrations**, and mark any new ones with a comment:

| What | Where | Why |
| --- | --- | --- |
| `Article.searchVector` generated `tsvector` column + GIN index | init migration | Full-text search on title (weight A) and body (weight B). The schema marks it `@default(dbgenerated())` so Prisma sees no drift. |
| `Topic.searchVector`, `Tag.searchVector` generated `tsvector` columns + GIN indexes | topic_tag_search migration | Search on topic title (A) and summary (B), and on tag name and slug. Same `dbgenerated()` trick. |
| `User_username_lowercase_check` | init migration | Usernames are stored lowercase, which makes them unique case-insensitively. |
| `Follow_not_self_check` | init migration | Nobody can follow themselves. |
| `Report_target_check` | init migration | A report points at exactly one article or comment, matching `targetType`. |
| Non-negative checks on positions, `readingMinutes`, `bytes`, redirect status codes | init migration | Basic sanity. |

Search matches articles through their topic and tags by joining `Topic` and `ArticleTag` and using those tables' own vectors; a generated column can only read its own row. See [search.md](search.md).

## Models

Every model has a `cuid` string `id` unless noted; join tables use composite primary keys.

### Accounts

| Model | Notes |
| --- | --- |
| `User` | `email` and `googleSub` are unique and only null after account deletion. `username` is unique, lowercase, and null until onboarding. Profile fields: `name`, `avatarUrl`, `bio`, `location`, `websiteUrl`, `githubUrl`, `linkedinUrl`. `role` (`USER`, `REVIEWER`, `ADMIN`), `themePreference`, `bannedAt`, `deletedAt`. |
| `Session` | `id` is the **SHA-256 hash** of the cookie value, never the raw value. `app` is `WEB` or `ADMIN`. `expiresAt`, `lastSeenAt`, `userAgent`, `ip`. Deleted with its user. |

**Account deletion** anonymises the user row instead of deleting it: personal fields are cleared, sessions are removed and `deletedAt` is set. The username stays reserved, and the user's articles and comments render as "Deleted user".

### Tracks and topics

| Model | Notes |
| --- | --- |
| `Track` | `slug` (unique), `title`, `description`, `position`. |
| `Topic` | Belongs to a track; `(trackId, slug)` is unique. `featuredArticleId` is **unique**, so a topic has at most one featured article. `needsBetterArticle` feeds the "Can you write it better?" sidebar. |
| `TrackProgress` | `(userId, topicId)`: a topic the user marked complete. |

### Articles

| Model | Notes |
| --- | --- |
| `Article` | `authorId`, optional `topicId` (null for standalone posts), `slug` unique per author, `title`, `coverUrl`, `bodyMarkdown`, `bodyHtml` (sanitised cache), `status`, `rankInTopic` (order among alternatives), `readingMinutes`, `submittedAt`, `publishedAt`, `scheduledFor` (when a `SCHEDULED` article goes live), `archivedAt`, `assigneeId` / `assignedAt` (reviewer assigned in the admin app; never shown publicly), `seriesId` / `seriesPosition` (its place in a series), `searchVector`. Never hard-deleted: archive instead. |
| `ArticleRevision` | An edit to a published article (`title`, `bodyMarkdown`, `status`, `updatedAt`, `submittedAt`, `assigneeId` / `assignedAt`). Starts as `DRAFT`; the live article is unchanged until it is approved. At most one open revision per article (partial unique index). |
| `Series` | An author's ordered group of their own published articles (`authorId`, `title`). Parts are the articles with its `seriesId`, ordered by `seriesPosition`. Deleting it leaves the articles published. See [`series.md`](series.md). |
| `ReviewNote` | A reviewer's `decision` and `note` on an article, optionally tied to a revision. |
| `Tag`, `ArticleTag` | Tags (`slug` unique) and the article ↔ tag join. |

Article lifecycle (`ArticleStatus`): `DRAFT → SUBMITTED → IN_REVIEW → PUBLISHED | CHANGES_REQUESTED | REJECTED`, `IN_REVIEW → SCHEDULED → PUBLISHED`, and `PUBLISHED → ARCHIVED`. See PRD §4. Who may make each transition is defined once in `@needcode/db` (`canTransitionArticle`, `canTransitionRevision`) and used by both apps; see [`articles.md`](articles.md).

### Community

| Model | Notes |
| --- | --- |
| `Comment` | `parentId` for replies (one level deep, enforced in the app). `editedAt`, `hiddenAt` (moderator), `deletedAt` (author; kept so replies keep their parent). |
| `Reaction` | `(userId, articleId, type)`, so each user gives at most one `LIKE` and one `INSIGHTFUL` per article. |
| `CommentLike`, `Bookmark` | Unique `(user, target)` pairs. |
| `Follow` | `(followerId, followingId)`; self-follows are rejected. |
| `TagFollow` | `(userId, tagId)`. |
| `Notification` | `type`, `payload` JSON, `readAt`. Create them only with `createNotification()` from `@needcode/db`: `NotificationPayloads` types each payload, and it skips notifications whose `actorId` is the recipient. Payloads must only hold data the recipient may see; pages look up links and names when they show them. `REVIEW_ASSIGNED` goes to a reviewer: `{ articleId, revisionId: string \| null, articleTitle, assignedById }` (`revisionId` set for edits). `NEW_FOLLOWER` is sent once per follower, ever, so refollowing doesn't repeat it. `FOLLOWED_AUTHOR_POSTED` is created only by `notifyFollowersOfNewArticle()`, which the admin app calls once when an article is first published. |

### Badges

| Model | Notes |
| --- | --- |
| `Badge` | Definitions with a stable `slug`, e.g. `featured-author`. |
| `UserBadge` | An award: `userId`, `badgeId`, optional `articleId` (the article that earned it) and `awardedById`. Unique on `(userId, badgeId, articleId)`. Kept when the article is later replaced as featured. |

Featuring an article and awarding its badge must happen **in one transaction**. Always use `featureArticle()` from `@needcode/db`, which does both, moves the previous featured article to the top of the alternatives and notifies the new and previous authors. Pass a transaction client to run it inside your own transaction, and `awardBadge: false` to feature without the badge. Never set `Topic.featuredArticleId` directly.

### Moderation and admin

| Model | Notes |
| --- | --- |
| `Report` | `targetType` plus exactly one of `articleId` / `commentId`. `reason` (`SPAM`, `ABUSE`, `PLAGIARISM`, `OTHER`), `note`, `status`, `resolvedById`, `resolvedAt`. "One open report per user per target" is enforced in the app. |
| `ReplyTemplate` | A saved review note shared by all reviewers: `title`, `body` (Markdown), optional `decision` to suggest it for, `createdById`. Managed and read only by the admin app. |
| `AuditLog` | Written by the admin app: `actorId`, `action`, `targetType`, `targetId`, `before`/`after` JSON. |
| `MediaAsset` | An image in R2: `ownerId`, `r2Key` (unique), `mime`, `bytes`, `width`, `height`, `confirmedAt` (null while the upload is pending; only confirmed assets may be used). See [`media.md`](media.md). |
| `Redirect` | `fromPath` (unique) → `toPath`, for changed topic slugs. |
| `RateLimit` | Fixed-window counters: `key` (`<policy>:user:<id>` or `<policy>:ip:<hmac>`), `count`, `windowStart`. Written only through `consumeRateLimit()`; old rows are pruned by the app. See [`security.md`](security.md#rate-limiting). |

## Diagram

```mermaid
erDiagram
  User ||--o{ Session : has
  User ||--o{ Article : writes
  Track ||--o{ Topic : contains
  Topic ||--o{ Article : "has alternatives"
  Topic |o--o| Article : features
  Article ||--o{ ArticleRevision : "pending edits"
  Article ||--o{ ReviewNote : reviewed
  Article ||--o{ ArticleTag : tagged
  Tag ||--o{ ArticleTag : ""
  Article ||--o{ Comment : has
  Comment ||--o{ Comment : replies
  User ||--o{ Reaction : gives
  Article ||--o{ Reaction : receives
  User ||--o{ Bookmark : saves
  User ||--o{ Follow : follows
  User ||--o{ TagFollow : follows
  User ||--o{ Notification : receives
  Badge ||--o{ UserBadge : awarded
  User ||--o{ UserBadge : earns
  Article |o--o{ UserBadge : "earned by"
  User ||--o{ TrackProgress : completes
  Topic ||--o{ TrackProgress : ""
  User ||--o{ Report : files
  User ||--o{ MediaAsset : uploads
  User |o--o{ Article : "assigned to review"
  User ||--o{ ReplyTemplate : writes
```
