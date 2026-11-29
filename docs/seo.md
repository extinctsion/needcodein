# SEO

Metadata, share images, `robots.txt`, `sitemap.xml` and structured data (PRD §5.9, issue #30). Code: `apps/web/lib/seo.ts`, `app/robots.ts`, `app/sitemap.ts` and `app/api/og/[username]/[slug]/route.tsx`.

## Per-page metadata

Every public page sets its title, description and canonical URL in `generateMetadata`. Absolute URLs come from `metadataBase` (`siteUrl()` in `lib/site.ts`). An article's canonical address is always `/@username/slug`, even when it is shown as a topic's featured article. Pages for missing content are `noindex`, as is `/search`.

## Share images

- An article with a cover uses the cover.
- Otherwise `articleImage()` points at **`GET /api/og/{username}/{slug}`**: a 1200×630 PNG card (site name, title, author, reading time) made with `next/og`. 404 unless the article is published. Cached for a day (not `immutable`, since an approved edit can change the title).
- Every other page uses `public/og-image.png`.

## robots.txt

Allows everything except `/api/` (but `/api/og/` stays crawlable, so link previews work), the internal `/u/` addresses, `/search` and the signed-in pages (`/write`, `/dashboard`, `/settings`, `/notifications`, `/onboarding`, `/sign-in`). Points at the sitemap.

## sitemap.xml

Home, the legal pages, every track and topic, every published article whose author has a username and isn't banned, and the profiles of those authors. Cached for hours and tagged `feed`, so a publish or archive through `POST /api/revalidate` refreshes it. Empty when the build has no database.

A single sitemap holds up to 50,000 URLs. Before we get there, split it with `generateSitemaps()`.

## Article JSON-LD

The article page includes a schema.org `Article` (`articleJsonLd()`) with headline, description, image, published and modified dates, keywords, the author (`Person`, linked to their profile unless the account is deleted), publisher and the CC BY-SA 4.0 licence. It is a text child of `<script type="application/ld+json">`, not `dangerouslySetInnerHTML`. React escapes `</script` inside it, and the JSON stays valid.
