# Changelog

All notable changes to `@needcode/db`. Versions follow the rules in [`docs/db-package.md`](../../docs/db-package.md#versioning).

## Unreleased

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
