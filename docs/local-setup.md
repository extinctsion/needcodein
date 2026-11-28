# Local setup

You need Node 24 and pnpm 10 (`corepack enable` gives you the right pnpm), plus a Postgres database. Pick **one** of the two database options below.

```bash
pnpm install
cp .env.example apps/web/.env.local
```

The Prisma CLI reads `DATABASE_URL` and `DIRECT_URL` from `apps/web/.env.local` (or from `packages/db/.env` if you create one). Env files are git-ignored: never commit them.

## Option A: Docker Postgres

```bash
docker compose up -d
```

Then set both URLs in `apps/web/.env.local`:

```bash
DATABASE_URL=postgresql://needcode:needcode@localhost:5432/needcode
DIRECT_URL=postgresql://needcode:needcode@localhost:5432/needcode
```

To start again from an empty database, run `docker compose down -v`.

## Option B: a Neon branch

1. In the Neon console, create a branch from your project (for example `dev-yourname`). Branches are free and isolated, so you can't break anyone else's data.
2. From **Connect**, copy two connection strings:
   - **Pooled** (the host contains `-pooler`) → `DATABASE_URL`
   - **Direct** (the same host without `-pooler`) → `DIRECT_URL`. Migrations need a direct connection.

## Migrate and seed

```bash
pnpm db:deploy   # apply all migrations
pnpm db:seed     # add sample tracks, topics, articles and users
```

The seed is idempotent: run it as often as you like. It refuses to run when `NODE_ENV=production`.

| Command | What it does |
| --- | --- |
| `pnpm db:migrate --name <change>` | Create a migration from your schema change and apply it |
| `pnpm db:deploy` | Apply pending migrations (what CI and production run) |
| `pnpm db:seed` | Load sample data |
| `pnpm db:reset` | **Drop everything**, re-apply migrations and re-seed. Local databases only |
| `pnpm db:studio` | Browse the data in Prisma Studio |

See [`database.md`](database.md) for the models and the hand-written SQL in migrations.

## Seed accounts

All seed users are fictional and use `@example.com` emails.

| Username | Role | Notes |
| --- | --- | --- |
| `needcode` | `ADMIN` | Team account; wrote several featured articles |
| `meera` | `REVIEWER` | Left a "changes requested" note on Kabir's WhatsApp draft |
| `riya` | `USER` | Featured Author ×2 (Design Twitter, Design Uber) |
| `arjun`, `kabir`, `dev` | `USER` | Alternatives, standalone posts, a submitted article, a draft |

To sign in as one of them without Google, set `DEV_LOGIN_ENABLED=true` in `apps/web/.env.local`, run `pnpm dev` and pick a user on `/sign-in` ([dev login](auth.md#dev-login)). Google sign-in also works locally once you set up a dev OAuth client ([`auth.md`](auth.md#setting-up-google)).

## Setting a user's role

There is no role screen at launch (PRD §5.1). Admins set roles directly in the database. Run this against the right database, then ask the user to sign in again:

```sql
UPDATE "User" SET role = 'REVIEWER' WHERE username = 'their-username';  -- or 'ADMIN', 'USER'
```

Role changes take effect on the user's next request, because the role is read from the database rather than stored in the session. To revoke access immediately, also delete their sessions:

```sql
DELETE FROM "Session" WHERE "userId" = (SELECT id FROM "User" WHERE username = 'their-username');
```
