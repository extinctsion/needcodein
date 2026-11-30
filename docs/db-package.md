# The `@needcode/db` package

`packages/db` holds the Prisma schema, the generated client and shared helpers such as `featureArticle()`. The web app uses it from the workspace. The private admin app (`extinctsion/needcodeadmin`) installs a released version from GitHub Packages.

**This repo owns the schema and its migrations.** Publishing ships the generated client only, never migrations. Migrations run only from this repo's deploy pipeline.

## Package name

GitHub Packages only accepts npm packages scoped to the account that owns the repo, so the published copy is called **`@extinctsion/needcode-db`**. In the workspace, and in every import in both repos, it is still `@needcode/db`. Consumers install it under that name with a pnpm alias (below).

## What is published

| Path | Contents |
| --- | --- |
| `dist/index.js` | ESM bundle: `getDb()`, `createPrismaClient()`, `featureArticle()`, `readingMinutes()`, `consumeRateLimit()`, `pruneRateLimits()`, `PrismaClient`, `Prisma`, every enum. Server only. |
| `dist/enums.js` | Enum values only, safe for client components (`@needcode/db/enums`). |
| `dist/rules.js` | Shared constants (tag limits, `RESERVED_SLUGS`), safe for client components (`@needcode/db/rules`). |
| `dist/**/*.d.ts` | Types, including the model types (`User`, `Article`, ...) and Prisma input types. |
| `prisma/schema.prisma` | The schema, for reference (`@needcode/db/schema.prisma`). |
| `CHANGELOG.md`, `README.md` | |

The Prisma client is generated before publishing, so consumers do not need the `prisma` CLI or the schema. Runtime dependencies: `@prisma/client`, `@prisma/adapter-pg` and `pg`. Node 22 or newer. Types resolve with `"moduleResolution": "bundler"` (the Next.js default).

`pnpm --filter @needcode/db pack:check` packs the package exactly as it would be published and checks it: required files are present; no migrations, seed data, sources or install hooks are shipped; the bundles import in plain Node; and a sample consumer typechecks. CI runs it on every pull request.

## Installing it (admin repo)

1. Create a token that can read packages:
   - **Locally:** a GitHub personal access token (classic) with the `read:packages` scope. Export it as `NODE_AUTH_TOKEN` in your shell. Never commit it.
   - **In GitHub Actions:** the workflow's `GITHUB_TOKEN` with `permissions: packages: read`. In the package's settings on GitHub ("Manage Actions access"), give the `needcodeadmin` repository read access.
   - **On Netlify:** add `NODE_AUTH_TOKEN` as an environment variable (a `read:packages` token).
2. Add an `.npmrc` at the repo root. It contains no secret, only a reference to the variable:

   ```ini
   @extinctsion:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
   ```

3. Install a pinned version under the `@needcode/db` name:

   ```bash
   pnpm add @needcode/db@npm:@extinctsion/needcode-db@0.1.0
   ```

   This writes `"@needcode/db": "npm:@extinctsion/needcode-db@0.1.0"` to `package.json`, so imports stay `import { getDb } from "@needcode/db"`.

4. Set `DATABASE_URL` (the pooled Neon URL) at runtime. The admin app never runs `prisma migrate`.

## Versioning

The package follows [semver](https://semver.org). Before 1.0, a minor bump (`0.x.0`) marks a breaking change and a patch bump (`0.0.x`) marks everything else.

| Change | Bump |
| --- | --- |
| Removing or renaming a model, field, enum value or export; making a field required; changing a helper's behaviour or signature in a breaking way | **major** (minor before 1.0) |
| Adding a model, optional field, enum value, index or helper | **minor** (patch before 1.0) |
| Fixes, docs, dependency updates with no API change | **patch** |

Adding an enum value can break a consumer's exhaustive `switch`, so call it out in the changelog.

Each schema change ships with its migration in the same pull request. Deploy the migration to production before releasing a version that relies on it, so the admin app never uses columns that don't exist yet.

## Releasing

1. In a pull request: bump `version` in `packages/db/package.json`, and move the `Unreleased` notes in `packages/db/CHANGELOG.md` under a new `## <version> - <date>` heading.
2. After it merges, tag `main` and push the tag:

   ```bash
   git tag db-v0.2.0 && git push origin db-v0.2.0
   ```

3. [`.github/workflows/release-db.yml`](../.github/workflows/release-db.yml) then checks that the tag matches the version and that the changelog has an entry. It validates the schema, typechecks, tests, builds, runs `pack:check` and publishes. It has no database URL and never runs migrations.
4. In the admin repo, bump the dependency (`pnpm add @needcode/db@npm:@extinctsion/needcode-db@0.2.0`).

A published version cannot be overwritten. To fix a bad release, publish a new patch.
