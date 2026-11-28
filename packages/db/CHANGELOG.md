# Changelog

All notable changes to `@needcode/db`. Versions follow the rules in [`docs/db-package.md`](../../docs/db-package.md#versioning).

## Unreleased

## 0.1.0 - 2026-11-28

First published version.

- Prisma schema for every MVP model (see `docs/database.md`), with the generated client built in.
- `createPrismaClient()` and `getDb()` (Postgres via `@prisma/adapter-pg`).
- `featureArticle()`: features an article and awards the Featured Author badge in one transaction.
- `readingMinutes()`.
- All enums, also from `@needcode/db/enums` for client components.
