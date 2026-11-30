# UI foundations

How the design in [`design/`](design/README.md) is wired into `apps/web`. Build new pages from these pieces rather than raw colours or one-off styles.

## Tokens

Colours are CSS variables in [`app/globals.css`](../apps/web/app/globals.css), exposed to Tailwind as utilities. Use the token, never a hex value, so both themes work:

| Utility | Use |
| --- | --- |
| `bg-bg` | Page background (Ivory / Charcoal) |
| `bg-surface` | Cards, header, footer |
| `bg-sunk` | Chips, code, wells |
| `border-border` | Borders and dividers |
| `text-text`, `text-muted` | Primary and secondary text |
| `bg-accent`, `text-on-accent`, `hover:bg-accent-hover` | Primary buttons, the mark tile |
| `text-accent-text` | Links and highlights |
| `bg-accent-soft` | Featured banner, accent pills |
| `bg-inverse`, `text-on-inverse` | Selected filter chip |

Also: `font-sans` (Inter), `font-serif` (Source Serif 4; headings use it by default), `font-mono` (JetBrains Mono), `rounded-control` (10px), `rounded-card` (14px), `rounded-card-lg` (16px) and `max-w-page` (1200px).

`lib/tokens.test.ts` checks that every text/background pair the components use is at least 4.5:1 in both themes, and that the two copies of the dark tokens match. Add a pair there when you introduce one.

## Theme

- With no choice saved, the site follows the system setting through `prefers-color-scheme` (works without JavaScript).
- The footer's theme switch saves `light` or `dark` in the `theme` cookie (choosing **System** deletes it) and sets `data-theme` on `<html>`.
- A small inline script in `<head>` (`themeScript` in `lib/theme.ts`) reads the cookie and sets `data-theme` before first paint, so there is no flash. The server never reads the cookie: doing so in the root layout would make every page dynamic.
- Once sign-in lands, the user's `themePreference` will set the same cookie.
- When the Content Security Policy lands (#13), allow the inline script by hash or nonce.

## Components

From `@/components/ui`:

| Component | Notes |
| --- | --- |
| `Button`, `ButtonLink` | `primary`, `secondary`, `ghost`; `size="icon"` for 44×44 icon buttons. Use `ButtonLink` for navigation and `Button` for actions. |
| `Link` | next/link with `tone` `accent` (running text), `plain` or `muted`. |
| `Input`, `Textarea`, `Select` | Always take a `label` (`hideLabel` keeps it for screen readers only), plus optional `hint` and `error`, wired to `aria-describedby` and `aria-invalid`. |
| `TagChip`, `TagChipButton`, `Tag` | Filter pills (link or toggle button) and small `#tag` links. |
| `Card` | Bordered surface; `as="article"`, `size="lg"`, `padded={false}` for full-bleed covers. |
| `Avatar` | Image or initials; decorative, so label the link around it. |
| `BadgePill` | Small `accent` or `neutral` label, e.g. "Featured for this topic". |
| `Skeleton`, `SkeletonText`, `SkeletonCard`, `SkeletonCardList` | Loading placeholders. Wrap a group in `Loading` (`role="status"` with one screen-reader `label`); the shapes themselves are `aria-hidden`. They pulse in `bg-sunk` and stop under `prefers-reduced-motion`. |

### Loading states

Use skeletons, not spinners or "Loading…" text. Put them in the `<Suspense fallback>` that already wraps a page's request-time part (feed, search, dashboard, onboarding, editor), and shape them like the content they stand in for, so nothing jumps when it arrives. With Cache Components the static shell is prefetched, so on navigation the fallback shows at once.

Don't add `loading.tsx` to the article or track routes: they await params outside `<Suspense>` on purpose, so an unknown address gets a real 404 status rather than a streamed one.

Layout pieces: `SiteHeader` (takes the signed-in `user` and unread count; shows "Sign in" when signed out, nothing while `loading`). The root layout renders `SiteHeaderForSession` inside `<Suspense>`, so the session is read at request time and pages stay prerendered, `SiteFooter`, `ThemeToggle`, `LogoMark`, `Wordmark`, and line icons in `components/icons.tsx`. Public URLs live in `lib/routes.ts`.

Every interactive element is at least 44px tall, has a visible focus ring, and is a real `<button>` or `<a>`.

Links inside a sentence use `Link` (or the same `underline underline-offset-4` classes): colour alone is not enough to tell them from the text around them. Don't fade whole blocks of text with `opacity`; muted text is already at the 4.5:1 limit.

### Accessibility checks

`apps/web/e2e/a11y.spec.ts` runs [axe](https://github.com/dequelabs/axe-core) (WCAG 2.2 A and AA rules) on the launch pages in light and dark themes, signed out and signed in as the seeded writer `riya`, against a production build. CI runs it in the database job and fails on any violation. Locally, with a seeded database:

```bash
pnpm build
pnpm --filter @needcode/web exec playwright install chromium   # once
pnpm --filter @needcode/web test:a11y
```

The same spec also tabs through each page from the top: the first stop must be the skip link, and every stop must be on screen with a visible focus outline, without trapping focus.

When you add a page, add its path to the lists at the top of the spec.

### Performance budget

`apps/web/lighthouserc.json` runs Lighthouse three times each on the home page and a seeded article page, with 4G throttling applied in the browser (`throttlingMethod: devtools`), and fails if the median run scores below 90 on Performance or takes 2 s or more for LCP (PRD §10). CI runs it after the accessibility checks. Locally, after `pnpm build` with a seeded database:

```bash
CHROME_PATH=/path/to/chrome pnpm --filter @needcode/web test:perf
```

Reports are written to `apps/web/.lighthouseci/`. Lighthouse's default simulated throttling reports a much later LCP (about 3.3 s) on a local server, because it assumes the page waits for the JavaScript to run. The body is in the static HTML, so real 4G measures about 1.7 s; the budget uses the real measurement.

## Brand assets and metadata

- The brand pack from [`design/brand/`](design/brand/README.md) is copied into `apps/web/public/` (logos, wordmarks, favicons, app icons, `site.webmanifest`, `og-image.png`). Edit the source in `docs/design/brand` and copy it over, so both stay the same.
- The root layout sets `icons`, `manifest`, `openGraph` and `twitter` metadata. Shared values (site name, description, Open Graph image size) live in `lib/site.ts`.
- `metadataBase` comes from `siteUrl()` in `lib/site.ts`, so Open Graph image URLs are absolute. It uses `APP_URL` if set; otherwise, on Netlify, the deploy's own URL (`DEPLOY_PRIME_URL`) on previews and branch deploys and the site's main URL (`URL`, the primary domain `https://needcode.in`) in production; otherwise `http://localhost:3000`.
- `lib/site.test.ts` checks that the files exist and that PNG sizes match what the metadata and manifest declare.
