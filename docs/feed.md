# Home feed

The home page (`/`), from the home screens in [`design/`](design/README.md) and PRD §5.2. Issue #21.

## URL

Everything lives in the query string, and each control is a plain link:

| Parameter | Values | Default |
| --- | --- | --- |
| `sort` | `relevant`, `latest`, `top`, `following` | `relevant` |
| `period` | `week`, `month`, `all` (only with `sort=top`) | `week` |
| `tag` | a tag slug | all tags |
| `page` | 1–10 | 1 |

Unknown values fall back to the default. `parseFeedQuery()` and `feedHref()` in [`lib/feed/query.ts`](../apps/web/lib/feed/query.ts) read and build these URLs. `#tag` links across the site (`routes.tag`) point to `/?tag=<slug>`.

## Sorts

- **Relevant:** `(reactions + 1) / (age in days + 2)^1.5`, like Hacker News. The newest featured article (one that is some topic's featured article) is shown above the list in a large card, and left out of the list. To favour recency more, raise `1.5` in `ORDER` in [`lib/feed/public.ts`](../apps/web/lib/feed/public.ts) (PRD §11, open question 2).
- **Latest:** newest first.
- **Top:** most reactions among articles published in the last 7 or 30 days, or all time.
- **Following:** newest articles by people the reader follows or with a tag they follow (combined with `tag` if set). It depends on who is looking, so the page calls `loadFeed(db, query, viewerId)` directly instead of the cached `getFeed()`. Signed-out readers get a sign-in prompt.

Ties break on publish date, then id, so pages never reorder. Only `PUBLISHED` articles whose author has a username are listed.

## Load more

"Load more" links to the next `page`, which renders every article so far (20 per page) and jumps to `#item-<n>`, where the new ones start. This needs no client JavaScript, at the cost of re-rendering earlier pages. It stops at page 10 (200 articles) and suggests Latest or a tag instead. Switch to cursor pagination with a client "Load more" if people regularly go that deep.

## Sidebar

- **Learning tracks:** every track and its first three topics.
- **Can you write it better?:** three topics without a featured article or flagged `needsBetterArticle` by admins (flagged ones first). "Submit yours" opens the editor with the topic picked (`/write?topic=<id>`).
- **Trending tags:** tags used most by articles published in the last 30 days, then overall.
- The filter chips above the feed are the eight most used tags. A tag from the URL that isn't among them is added as a chip.

## Following people and tags

`<Follow>` (`components/follow.tsx`) is the Follow / Following button on profiles and, when a `tag` is selected, above the feed. It posts a form to the `saveFollow` server action (`app/follow/actions.ts`), so it works without JavaScript. The action checks the session and username on the server, rate-limits (`follow` policy), and sets rather than toggles the follow (`setFollow()` in `lib/follows.ts`), so repeats are harmless. You can't follow yourself, banned or deleted users, or tags that don't exist. Following a person refreshes their cached profile (`user:<id>`) so the follower count updates at once. A new follow notifies the person followed (`NEW_FOLLOWER`), at most once per follower. Signed-out readers get a sign-in link, and users without a username an onboarding link.

## Caching and rendering

`getFeed()` (`cacheLife("minutes")`) and `getFeedSidebar()` (`cacheLife("hours")`) are `"use cache"` functions tagged `feed`. The admin app revalidates `feed` through [`POST /api/revalidate`](revalidate-api.md) when it publishes, archives or features an article or changes tracks and topics (see the tag table in [article-page.md](article-page.md#caching)). Otherwise new articles and reaction counts show within a few minutes.

The page reads the query string, so the feed streams in after the prerendered shell. Streamed content needs JavaScript to appear, so the shell also holds the default first page (Relevant, all tags) inside `<noscript>`, with a note that sorting and filters need JavaScript. Readers with JavaScript see "Loading articles…" briefly instead. A build without a database (CI) leaves the `<noscript>` copy out.

## Not yet

- **Bookmark button** on cards: comes with bookmarks (#23).
- Comment counts are shown, and stay 0 until comments (#24) land.

## Tests

- `lib/feed/query.test.ts`: URL parsing and building.
- `lib/feed/public.db.test.ts` (real database, `TEST_DATABASE_URL`): each sort and period, Load more, the featured card, the sidebar.
