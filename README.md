# needcode

An open-source community for **system design and DSA articles**. Read curated articles for each topic, follow learning tracks, and write your own approach. The best article for a topic becomes its featured article, and its author earns a badge.

![The needcode home feed: a featured article, community posts and learning tracks](docs/images/home.png)

**Status:** building towards launch. See the [product requirements](docs/PRD.md) and the [roadmap](https://github.com/extinctsion/needcodein/issues/49).

## Stack
Next.js · TypeScript · Prisma · Neon Postgres · Cloudflare R2 · Netlify

## Local setup (about 5 minutes)
Requires **Node 24** (see `.nvmrc`), **pnpm 10** (`corepack enable` picks the pinned version) and **Docker** for the database (or a free [Neon](https://neon.tech) branch instead).

```bash
pnpm install
cp .env.example apps/web/.env.local
docker compose up -d                  # local Postgres
```

In `apps/web/.env.local`, set the database URLs and turn on dev login. Nothing else is needed to run the app:

```bash
DATABASE_URL=postgresql://needcode:needcode@localhost:5432/needcode
DIRECT_URL=postgresql://needcode:needcode@localhost:5432/needcode
DEV_LOGIN_ENABLED=true                # sign in as a seeded user, no Google keys needed
```

```bash
pnpm db:deploy && pnpm db:seed        # create tables and load sample data
pnpm dev                              # http://localhost:3000
```

Open <http://localhost:3000/sign-in> and pick a seeded user, such as `needcode` (admin) or `riya` (writer).

Full steps, including a Neon branch instead of Docker: [docs/local-setup.md](docs/local-setup.md). Hosting, previews and migrations in production: [docs/deployment.md](docs/deployment.md). Security headers, CSRF and rate limits: [docs/security.md](docs/security.md); reporting a vulnerability: [SECURITY.md](SECURITY.md).

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the web app in development mode |
| `pnpm build` | Production build of every package |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript in strict mode |
| `pnpm test` | Vitest unit tests |
| `pnpm test:a11y` | axe accessibility checks in a browser (needs `pnpm build` and a seeded database, see [docs/accessibility.md](docs/accessibility.md)) |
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
Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, house rules and label guide, and start with an issue labelled [`good first issue`](https://github.com/extinctsion/needcodein/labels/good%20first%20issue). Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## License
[MIT](LICENSE)
