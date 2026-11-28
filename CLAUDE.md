# needcodein: guide for Claude and contributors

needcode.in is an open-source community for system design and DSA articles. Read `docs/PRD.md` before starting any feature. For UI work, follow the screens and design tokens in `docs/design/` (PNG for the look, HTML for exact values).

## This repo is public
- Never commit secrets, tokens, real user data or anything about admin-only internals.
- `.env.example` lists variable names only.
- Every permission check must run on the server. Assume anyone can read this code.

## Companion repo
- Admin panel: `extinctsion/needcodeadmin` (private), served at admin.needcode.in.
- **This repo owns the database schema and migrations** in `packages/db`, published to GitHub Packages as `@extinctsion/needcode-db` and imported as `@needcode/db` (see `docs/db-package.md`). Make schema changes here first, release with a `db-v*` tag, then bump the version in the admin repo.
- The admin app refreshes public pages by calling `POST /api/revalidate` with a shared secret. Keep that endpoint's contract stable and documented in `docs/`.
- If a task needs a change in both repos, open linked issues in each and mention the other issue's URL.

## Stack
- pnpm workspace: `apps/web` (Next.js App Router, TypeScript) and `packages/db` (Prisma + Neon Postgres).
- Our own Google OAuth with database sessions. Do not add NextAuth, Better Auth, Clerk or similar.
- Prisma ORM. Images go to Cloudflare R2 through presigned URLs. Hosted on Netlify.
- Tailwind with the design tokens: Ivory `#FAF9F5`, Slate `#141413`, Clay `#B5532F` (light) and `#D97757` (dark), Charcoal `#262624`. Fonts: Source Serif 4 for headings, Inter for UI, JetBrains Mono for code.

## Conventions
- Conventional commits (`feat:`, `fix:`, `docs:`...). One issue per pull request where possible.
- Render Markdown only with `renderMarkdown()` from `@needcode/markdown` (sanitized with rehype-sanitize; see `docs/markdown.md`) and show it with `<MarkdownBody>`. Never use `dangerouslySetInnerHTML` on anything else.
- Featuring an article and awarding its badge happen in one transaction.
- Accessibility: real buttons and links, labels on inputs, 4.5:1 contrast, 44px touch targets.
- Before opening a pull request, run typecheck, lint, tests and build.
