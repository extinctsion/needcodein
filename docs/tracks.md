# Track and topic pages

Learning tracks at **`/<track>`** and topics at **`/<track>/<topic>`**. PRD §4 and §5.8, issue #19.

Code: `apps/web/app/[track]/page.tsx`, `apps/web/app/[track]/[topic]/page.tsx` and `apps/web/lib/tracks/public.ts`. Build links with `routes.track()` and `routes.topic()`.

Static top-level pages win over `/<track>`, so a track can't use the slug of one. The list is `RESERVED_SLUGS` in `@needcode/db/rules`, shared with usernames and the admin app; a test in `apps/web/lib/username.test.ts` fails if a top-level route is missing from it. Add new routes there.

Admins create tracks in the admin app. A track with `publishedAt = null` is hidden from the public site, with its topics, until an admin publishes it; tracks that existed before `db-v0.5.0` were published by the migration.

Hidden means hidden everywhere public (issue #96): the track and topic pages answer 404 and aren't prerendered, and the track is left out of the feed sidebar ("Tracks" and "Can you write it better?"), the featured card, the sitemap, topic results and suggestions in search, reader progress, and the editor's topic picker. `saveDraft` rejects a topic in a hidden track, except one the draft already has, so hiding a track never breaks autosave. An article in a hidden topic stays readable at `/@username/slug`, without its topic, "Other approaches" or "Next in track".

## What they show

- **Track page:** the track's title and description, then its topics in admin-defined order (`Topic.position`). Each topic shows its featured article (title, author, reading time) or "No featured article yet".
- **Topic page:** the address is stable and always shows the topic's **featured article**, rendered with the same `<ArticleView>` as `/@username/slug`. Its canonical link points to `/@username/slug`, so the article is indexed once.
- A topic with no featured article (or one that isn't `PUBLISHED`) shows a "Write the first article" prompt (`/write?topic=<id>`) and its published articles in the admins' order (`rankInTopic`, then newest).

## Progress

Signed-in readers mark topics complete (PRD §5.8, issue #29). Rows live in `TrackProgress`, so progress follows them across devices.

- **Article page:** a featured article shows "Mark as complete" (or "Completed ✓" to undo) in its sidebar; signed-out readers get a sign-in link. It posts to the `saveProgress` server action (`app/progress/actions.ts`), rate limited by the `progress` policy.
- **Track page:** a progress bar under the description, "3 of 8 topics".
- **Profile:** a bar per track, shown only to the profile's owner (checked on the server, like bookmarks).

Code: `lib/tracks/progress.ts` and `components/track-progress.tsx`. These pages are cached for everyone, so the per-user parts are server components inside `<Suspense>` that stream in per request; nothing per-user is cached.

## Caching

Both pages are static and cached ("use cache") like article pages. The admin app refreshes them through [`POST /api/revalidate`](revalidate-api.md) with the tags in [article-page.md](article-page.md#caching):

- Changing a topic's featured article: revalidate `topic:<topicId>` and `track:<trackId>`. The topic page then loads the new article.
- Adding, removing or reordering topics: `track:<trackId>`.
- A track or topic created at an address that was visited before (cached as "not found"): `track-path:<slug>` or `topic-path:<track>/<topic>`.
- Publishing or hiding a track (setting or clearing `publishedAt`): `track:<trackId>` and `feed`. The track page, its topic pages and its articles carry `track:<trackId>` even while hidden; `feed` covers the sidebar, the featured card, the sitemap and search. The editor's topic picker isn't cached.

The build prerenders every track and topic. Without a database (CI) it prerenders a placeholder only.

## Redirects for renamed slugs

When an admin renames a track or topic, they add a `Redirect` row (`fromPath` → `toPath`, `statusCode` 301 by default). `proxy.ts` answers matching page requests with that status before any page renders, keeping the query string for same-site targets. A page can't do this itself: the root layout streams, so a redirect thrown during render would arrive as a 200.

On Netlify the proxy runs as an **edge function**, which can't load the Postgres driver, so it never touches the database: it reads the table from `GET /api/redirects` (CDN-cached for 60 s), keeps it in memory and reloads it every minute (`lib/redirects/table.ts`). A new row takes up to about two minutes to apply. **Don't import `@needcode/db` (or anything that does) into `proxy.ts`**: the Netlify build fails while bundling the edge function. If the table can't be loaded, pages are served without redirects until the next reload. The same rows can redirect any old URL, not only tracks and topics.
