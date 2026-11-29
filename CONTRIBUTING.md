# Contributing to needcode

Thanks for helping. needcode.in is built in the open, and outside contributions are welcome: code, docs, bug reports and articles.

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md). Found a security problem? Don't open an issue: follow [SECURITY.md](SECURITY.md).

## Two ways to contribute

- **Write an article.** You don't need this repo for that. Sign in on [needcode.in](https://needcode.in), click **Write**, and submit for review. Article text is licensed CC BY-SA 4.0.
- **Change the code.** Read on.

## Find something to work on

1. Look for issues labelled [`good first issue`](https://github.com/extinctsion/needcodein/labels/good%20first%20issue) or [`help wanted`](https://github.com/extinctsion/needcodein/labels/help%20wanted). The [roadmap issue](https://github.com/extinctsion/needcodein/issues/49) shows the build order.
2. Comment on the issue to say you're taking it, so two people don't do the same work.
3. For anything bigger than a bug fix, read [`docs/PRD.md`](docs/PRD.md) and the doc for that area in [`docs/`](docs/) first. For UI work, follow the designs in [`docs/design/`](docs/design/) and [`docs/ui.md`](docs/ui.md).

Not sure about an approach? Ask on the issue before you write the code.

## Set up

Follow the 5-minute setup in the [README](README.md#local-setup). You only need a Postgres database: set `DATABASE_URL` and `DIRECT_URL`, and set `DEV_LOGIN_ENABLED=true` to sign in as a seeded user without Google. Google sign-in and image uploads need their own keys, which you only need when you work on those areas ([`docs/auth.md`](docs/auth.md), [`docs/media.md`](docs/media.md)).

## Make your change

- Branch from `main`. One issue per pull request where possible.
- Use [conventional commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`. Add a scope if it helps, e.g. `feat(editor): ...`.
- Add or update tests for logic you change. Database tests live in `*.db.test.ts` files.
- Update the doc in `docs/` that describes the behaviour you changed.

### House rules

These come from [`CLAUDE.md`](CLAUDE.md), which applies to people and AI agents alike:

- **This repo is public.** Never commit secrets, tokens or real user data. `.env.example` lists variable names only.
- **Every permission check runs on the server.** Assume anyone can read this code.
- **Database changes** go in `packages/db` with a migration (`pnpm db:migrate --name <change>`). The admin app depends on this package, so read [`docs/db-package.md`](docs/db-package.md) first.
- **Markdown** is rendered only with `renderMarkdown()` and shown with `<MarkdownBody>`. Never use `dangerouslySetInnerHTML` on anything else.
- **Auth** is our own Google OAuth with database sessions. Please don't add NextAuth, Clerk or similar.
- **Accessibility:** real buttons and links, labels on inputs, 4.5:1 contrast, 44px touch targets, keyboard reachable.

## Before you open a pull request

Run what CI runs:

```bash
pnpm format:check
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Then open the pull request against `main` and fill in the template. Link the issue with `Closes #123`. CI runs on every pull request, forks included, without any secrets. A maintainer will review it; small, focused pull requests get reviewed fastest.

## Labels

| Label | Meaning |
| --- | --- |
| `good first issue` | Small and well-described. A good place to start |
| `help wanted` | We'd especially welcome a contributor on this one |
| `priority: P0` … `priority: P3` | Build order: P0 blocks launch, P1 is needed for launch, P2 is the next milestone, P3 is later |
| `type:feature`, `type:chore`, `type:docs` | New behaviour; maintenance or tooling; documentation only |
| `bug` | Something doesn't work as documented |
| `area:*` | The part of the product, e.g. `area:editor`, `area:feed`, `area:auth`, `area:db`, `area:ui` |
| `accessibility` | Affects keyboard, screen reader or contrast support |
| `cross-repo` | Also needs a change in the private admin app. A maintainer handles that side |

New issues from the templates get `bug` or `type:feature`; a maintainer adds priority and area.

## License

By contributing code you agree that it is licensed under the project's [MIT licence](LICENSE).
