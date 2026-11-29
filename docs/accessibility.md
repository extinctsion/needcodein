# Accessibility checks

Target: WCAG 2.2 AA (PRD §5.9 and §10). Every pull request runs [axe](https://github.com/dequelabs/axe-core) in Chromium against the launch pages. The CI job fails on any violation.

## What runs
`apps/web/e2e/a11y.spec.mts` loads each page against a production build (`next start`) and the seeded database. It runs in light and dark themes, then checks the rules tagged `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa`.

- **Signed in** as the seeded writer `riya`: home, article, profile, track, topic, search, editor, dashboard, notifications and settings.
- **Signed out:** home, article and sign-in.

`e2e/global-setup.mts` signs in by creating a `Session` row with the app's own `createSession()`, so the checks need no Google keys and no dev login (dev login only works under `next dev`). Each test also fails if the page redirects, for example to sign-in after a lost session.

## Run it locally
With the database migrated and seeded (see [local-setup.md](local-setup.md)), and `DATABASE_URL` exported in your shell, since Playwright doesn't read `.env.local`:

```bash
pnpm build
pnpm --filter @needcode/web exec playwright install chromium   # first time only
pnpm test:a11y
```

Stop `pnpm dev` first, or the run reuses that server on port 3000 instead of starting the production build. A failure prints each rule, its help text and the CSS selectors of the offending elements.

## Adding a page
Add it to `signedIn` or `signedOut` in `e2e/a11y.spec.mts`, using a path the seed data serves.

## Patterns the checks have caught
- **Inline links need more than colour.** Use `<Link>` from `components/ui` (accent tone is underlined), not a bare `<a>` or `<NextLink>` with `text-accent-text`.
- **The label must include the visible text** (WCAG 2.5.3). If a button shows "H2", its `aria-label` must contain "H2". An avatar showing initials puts them in the link's name.
- **Don't fade text with `opacity`.** Muted states that reduce text below 4.5:1 fail. Dim the decorative parts instead.

## Not automated
axe finds roughly a third of WCAG issues. Keyboard-only walkthroughs, screen reader checks and the Lighthouse performance budget (PRD §10) are still manual for now.
