# Deployment

needcode is hosted on **Netlify**, with **Neon** Postgres. Production is at **https://needcode.in**, with **https://needcode.netlify.app** as the Netlify address (see [Domains](#domains)).

| Deploy | When | Database | Migrations |
| --- | --- | --- | --- |
| **Production** | Every push to `main` | Neon `main` branch | `prisma migrate deploy` in the Netlify build, before `next build` |
| **Deploy preview** | Every pull request | Neon `preview` branch (seed data only), or `preview/pr-<number>` when [`preview-db.yml`](../.github/workflows/preview-db.yml) is set up | `prisma migrate deploy` in the Netlify build, before `next build` (skipped if `DIRECT_URL` isn't set) |
| **Branch deploy** (if enabled) | Pushes to other branches | Neon `preview` branch | Same as deploy previews |

In Netlify, `DATABASE_URL` and `DIRECT_URL` have **different values per deploy context**: Production points at the production branch; Deploy Previews, Branch deploys and Preview Server point at the `preview` branch. Never give previews the production values: preview builds run migrations, so they would apply a pull request's unmerged migrations to production.

Previews share the `preview` branch, so every pull request's migrations reach it when its preview builds, before the pull request is merged. Migrations are additive (see [Production deploys and migrations](#production-deploys-and-migrations)), so other previews keep working. To start it over (for example after a closed pull request left a migration behind), wipe and seed it from your machine:

```bash
DIRECT_URL='<preview direct URL>' DATABASE_URL='<preview pooled URL>' pnpm db:reset
DIRECT_URL='<preview direct URL>' DATABASE_URL='<preview pooled URL>' pnpm db:seed
```

Config lives in [`apps/web/netlify.toml`](../apps/web/netlify.toml). Netlify installs the Next.js adapter (OpenNext) automatically.

## One-time setup

### 1. Neon

1. **Production:** the project's default branch (`main`). Copy its pooled and direct connection strings.
2. **`preview-base`:** a branch that holds **seed data only**. Every pull request's database is copied from it, so it must never contain real user data. Create it from `main`, then wipe and seed it from your machine:

   ```bash
   DIRECT_URL='<preview-base direct URL>' DATABASE_URL='<preview-base pooled URL>' pnpm db:reset
   ```

   Run this again whenever you want previews to start from fresh seed data. Migrations added later are applied to each PR branch by the workflow.
3. Create a Neon API key (Account settings → API keys).

### 2. Netlify site

Import `extinctsion/needcodein` and set, under **Site configuration → Build & deploy**:

| Setting | Value |
| --- | --- |
| Base directory | *(empty: the repo root)* |
| Package directory | `apps/web` |
| Build command / Publish directory | Leave empty: `netlify.toml` sets them |
| Deploy previews | On, for pull requests against `main` |

Node comes from `.nvmrc`, and pnpm from `packageManager` in `package.json`.

Under **Site configuration → Build & deploy → Sensitive variable policy**, choose **Require approval** for fork pull requests, so outside contributors' preview builds don't receive secrets until a maintainer approves them.

### 3. Netlify environment variables

Names come from [`.env.example`](../.env.example). Set them in **Site configuration → Environment variables**, with different values per deploy context:

| Variable | Production | Deploy previews and branch deploys |
| --- | --- | --- |
| `DATABASE_URL` | Neon `main`, pooled | `preview-base`, pooled (fallback; each PR overrides it, see below) |
| `DIRECT_URL` | Neon `main`, direct | `preview-base`, direct |
| `APP_URL` | Leave unset: Netlify's `URL` is the primary domain, https://needcode.in. Set it only to override that | Leave unset (previews use their own URL) |
| `SESSION_SECRET` | Long random value | A **different** random value |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Production OAuth client ([`auth.md`](auth.md)) | Dev OAuth client |
| `GOOGLE_REDIRECT_URI` | Optional: defaults to the site URL + `/api/auth/google/callback` | Leave unset, so each preview uses its own URL |
| `R2_*` | Production bucket ([`media.md`](media.md#setting-up-r2)). `R2_PUBLIC_URL` and `R2_ACCOUNT_ID` are also read **at build time** for the Content Security Policy ([`security.md`](security.md)) | Leave unset: previews run without image uploads |
| `REVALIDATE_SECRET` | Shared with the admin app (#20) | A different value |
| `DEV_LOGIN_ENABLED` | Never set | Never set |

Mark connection strings and secrets as **secret** where your plan allows it. `DIRECT_URL`, `R2_PUBLIC_URL` and `R2_ACCOUNT_ID` must reach the **Builds** scope (production runs migrations during the build; the CSP is fixed at build time). Everything else must reach **Functions**. Leaving the default "all scopes" covers both.

### 4. GitHub (for per-PR databases)

In **Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `NEON_API_KEY` | The Neon API key |
| Secret | `NETLIFY_AUTH_TOKEN` | A Netlify personal access token (User settings → Applications) |
| Variable | `NEON_PROJECT_ID` | The Neon project ID |
| Variable | `NETLIFY_SITE_ID` | Netlify → Site configuration → Site ID |
| Variable (optional) | `NEON_PREVIEW_PARENT_BRANCH` | Defaults to `preview-base` |

Until `NEON_PROJECT_ID` is set, the workflow skips itself, and previews use the fallback database.

## How a pull request gets its database

On every push to a pull request from this repo, `preview-db.yml`:

1. Creates the Neon branch `preview/pr-<number>` from `preview-base` (or reuses it).
2. Runs `pnpm db:deploy` and `pnpm db:seed` against it (the seed is idempotent).
3. Sets `DATABASE_URL` and `DIRECT_URL` in Netlify as **branch-specific values** for the pull request's branch. Netlify applies branch values to deploy previews of that branch.

When the pull request is closed or merged, it deletes the Neon branch and removes the branch values.

Limitations:
- **First push:** Netlify starts building the first preview while the workflow is still running, so that one preview may use the `preview-base` fallback. Later pushes use the PR's own branch. To switch at once, use **Retry deploy** in Netlify.
- **Fork pull requests** get no secrets, so the workflow skips them, and their previews use the fallback database.
- Each active branch uses Neon compute. Deleting branches when pull requests close keeps you within the free plan's limits.

## Production deploys and migrations

A push to `main` runs `pnpm db:deploy && pnpm --filter @needcode/web build`. The production build fails at once, without deploying, if no database URL is set.

The migration runs **before** the new code is live, and stays applied even if the build fails. So migrations must keep working with the code that is currently deployed (expand, then contract):

1. Add new columns and tables as nullable or with defaults, and deploy.
2. Switch the code to use them, and deploy.
3. Drop the old columns in a later release.

To roll back, use **Publish deploy** on an earlier deploy in Netlify. That rolls back code, not the database; fix data issues with a new migration.

## Domains

- **Production:** `needcode.in`, the **primary domain** in Netlify → Domain management. Netlify's `URL` is therefore needcode.in, which `siteUrl()` and the Google callback use when `APP_URL` is unset. Netlify redirects the site's other addresses (`needcode.netlify.app`, and `www.needcode.in` once added) to it.
- **Netlify address:** `needcode.netlify.app`. Deploy previews live at `deploy-preview-<N>--needcode.netlify.app`.
- **Admin:** `adminneedcode.netlify.app` today; `admin.needcode.in` later (companion repo).
- **Images:** `media.needcode.in`, a custom domain on the R2 bucket (Cloudflare dashboard → R2 → bucket → Settings → Custom domains), set up with #15. See [`media.md`](media.md).

### Google OAuth redirect URIs

The OAuth client (see [`auth.md`](auth.md)) lists these authorized redirect URIs:

| URI | For |
| --- | --- |
| `https://needcode.in/api/auth/google/callback` | Production |
| `https://needcode.netlify.app/api/auth/google/callback` | Netlify address |
| `http://localhost:3000/api/auth/google/callback` | Local web app |
| `https://adminneedcode.netlify.app/api/auth/google/callback` | Admin app |
| `http://localhost:3001/api/auth/google/callback` | Local admin app |

Google does not accept wildcards, so **Google sign-in does not work on deploy previews** unless you add that preview's exact callback URI. When the admin app moves to `admin.needcode.in`, add its callback here and in Google Cloud Console.

## Check a Netlify build locally

```bash
npx netlify-cli@27.17.0 build --offline --context deploy-preview --filter @needcode/web
```

This runs the same build and the Next.js adapter without deploying. `--context production` also runs the migrations, so set `DIRECT_URL` first.
