# needcode

An open-source community for **system design and DSA articles**. Read curated articles for each topic, follow learning tracks, and write your own approach. The best article for a topic becomes its featured article, and its author earns a badge.

**Status:** planning. See the [product requirements](docs/PRD.md).

## Stack
Next.js · TypeScript · Prisma · Neon Postgres · Cloudflare R2 · Netlify

## Local setup
Requires **Node 24** (see `.nvmrc`) and **pnpm 10** (`corepack enable` picks the pinned version).

```bash
pnpm install
cp .env.example apps/web/.env.local   # then set DATABASE_URL and DIRECT_URL
docker compose up -d                  # local Postgres (or use a Neon branch)
pnpm db:deploy && pnpm db:seed        # create tables and load sample data
pnpm dev                              # http://localhost:3000
```

Full steps, including a Neon branch instead of Docker: [docs/local-setup.md](docs/local-setup.md). Hosting, previews and migrations in production: [docs/deployment.md](docs/deployment.md). Security headers, CSRF and rate limits: [docs/security.md](docs/security.md); reporting a vulnerability: [SECURITY.md](SECURITY.md).

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the web app in development mode |
| `pnpm build` | Production build of every package |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript in strict mode |
| `pnpm test` | Vitest unit tests |
| `pnpm format` | Format code with Prettier |
| `pnpm format:check` | Check formatting without writing |
| `pnpm db:validate` / `pnpm db:generate` | Validate the Prisma schema / generate the client |
| `pnpm db:migrate` / `pnpm db:deploy` | Create a migration / apply pending migrations |
| `pnpm db:seed` / `pnpm db:reset` / `pnpm db:studio` | Load sample data / rebuild a local database / browse data |

### Continuous integration
Every pull request (forks included) and every push to `main` runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml): format check, Prisma validate and generate, typecheck, lint, tests and build. A second job migrates and seeds a throwaway Postgres and runs the database tests. It runs with a read-only token and no secrets. Run the same commands locally before opening a pull request.

## Repo layout
```
apps/web/      needcode.in (Next.js App Router)
packages/db/   Prisma schema and client (@needcode/db), see docs/db-package.md
packages/markdown/  Markdown renderer shared with the admin app (@needcode/markdown), see docs/markdown.md
docs/          PRD, designs, UI foundations (docs/ui.md) and contracts
```

## Contributing
Full contribution guidelines are coming soon. Issues labelled `good first issue` are the best place to start.

## License
[MIT](LICENSE)
