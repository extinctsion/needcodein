# Article page

The public page for a published article, at **`/@username/slug`**. PRD §5.3, issue #18, designs `article-*` in [`design/`](design/README.md). Reactions (#23), comments (#24) and Follow (#27) are added to this page by their own issues.

Code: `apps/web/app/u/[username]/[slug]/page.tsx` and `apps/web/lib/articles/public.ts`.

## Address

A folder name can't start with `@` in the App Router (that marks a parallel route), so the page lives at `app/u/[username]/[slug]`. `next.config.ts` **rewrites** `/@:username/:slug` to it and **redirects** (308) the internal `/u/...` address to the public one, so each article has one URL. Usernames match in any case; the canonical link always uses the stored one. Build links with `routes.article(username, slug)`.

An article keeps its slug once published: approved edits change the title but not the address.

## What it shows

- Featured banner (when the article is its topic's featured article), breadcrumb (track › topic), title, tags, and the author with a **Featured Author** badge, dates (posted; updated when an edit was approved) and reading time.
- The body, rendered with `renderMarkdown()` and `articleRenderOptions()`, inside `<ArticleHeader>` and `<MarkdownBody>`: **the same code as the editor preview**, so what the author previewed is what readers see.
- A table of contents from the headings (h2 and h3), highlighting the section being read. Without JavaScript it is a plain list of links.
- **Other approaches**: the topic's other published articles, the featured one first, then by `rankInTopic` (admins' order), then newest. Up to 6. "Submit your approach" opens the editor with the topic picked (`/write?topic=<id>`).
- **Next in track**: the next topic in the track that has a featured article, linking to that article.
- The author card (name, location, bio, badges with counts), and the licence credit: "Text by *author*, licensed under CC BY-SA 4.0".
- A deleted account's articles stay up, credited to "Deleted user", with no profile link (PRD §10).

## Who can see it

Only `PUBLISHED` articles. Drafts, articles in review, rejected and archived ones show the not-found page with `noindex`, the same as an address that doesn't exist, so nothing about unpublished work leaks.

**Known limit:** an address that wasn't prerendered answers with HTTP status 200 and the not-found page, because with Cache Components the page shell is streamed before the article lookup finishes. A true 404 status needs `export const ensureStatic = "navigation"`, which isn't possible while the root layout reads the session cookie for the header. Moving the header's account area to the browser would allow it (see the end of this page).

## Caching

The page is static. `getArticlePage()` is a `"use cache"` function (`cacheLife("days")` as a safety net) that loads the article and renders its Markdown. The build prerenders the 50 most recently published articles; any other article is rendered on its first visit and then cached. A build without a database (CI) prerenders a placeholder only.

The cache is refreshed by tag. **Whatever changes public content must revalidate the matching tags**, which for now means the admin app through [`POST /api/revalidate`](revalidate-api.md):

| Tag | Revalidate when |
| --- | --- |
| `article:<articleId>` | the article is published, archived or restored, an edit is approved, or it is featured |
| `article-path:<username>/<slug>` | an article is **first published** at that address (a visit before then cached "not found") |
| `topic:<topicId>` | the topic's featured article changes, or an article joins or leaves the topic, or `rankInTopic` changes |
| `track:<trackId>` | topics are added, removed or reordered, or a topic's featured article changes ("Next in track") |
| `track-path:<slug>`, `topic-path:<track>/<topic>` | a track or topic is created at an address that was visited before (see [tracks.md](tracks.md)) |
| `feed` | an article is published or archived, featured or unfeatured, or a track or topic changes (home feed and its sidebar, [feed.md](feed.md); search results, [search.md](search.md)) |
| `user:<userId>` | the author's name, avatar, bio or location changes, they earn a badge, or the account is deleted |

The tag helpers are `articleTags` in `lib/articles/public.ts`. Reaction counts on the "Other approaches" cards can lag until one of these is revalidated (PRD §5.3 allows that).

## Tests

`lib/articles/public.db.test.ts` (real database, CI's database job): only published articles are shown, username matching, deleted authors, other approaches and their order, next in track, badges, cache tags. `lib/articles/excerpt.test.ts` covers the meta description.

## Possible next steps

- **True 404 status:** load the header's account area in the browser (for example from a small `/api/me` route) instead of reading the session cookie in the root layout. Every page could then be fully static, and this route could use `ensureStatic = "navigation"`.
- **Store the rendered HTML:** the page renders Markdown on each cache miss. Rendering when an article is published and reading `Article.bodyHtml` (plus stored headings) would make cache misses cheaper. It isn't needed at this size.
