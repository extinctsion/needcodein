# needcode

An open-source community for **system design and DSA articles**. Read curated articles for each topic, follow learning tracks, and write your own approach. The best article for a topic becomes its featured article, and its author earns a badge.

**Status:** planning. See the [product requirements](docs/PRD.md).

## Stack
Next.js · TypeScript · Prisma · Neon Postgres · Cloudflare R2 · Netlify

## Local setup
Requires **Node 24** (see `.nvmrc`) and **pnpm 10** (`corepack enable` picks the pinned version).

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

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

### Continuous integration
Every pull request (forks included) and every push to `main` runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml): format check, Prisma validate and generate, typecheck, lint, tests and build. It runs with a read-only token and no secrets. Run the same commands locally before opening a pull request.

## Repo layout
```
apps/web/      needcode.in (Next.js App Router)
packages/db/   Prisma schema and client, published as @needcode/db
docs/          PRD, designs and contracts
```

## Contributing
Full contribution guidelines are coming soon. Issues labelled `good first issue` are the best place to start.

## License
[MIT](LICENSE)
