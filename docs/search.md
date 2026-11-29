# Search

`/search?q=…`, from the header's search box (PRD §5.2). Issue #22. On phones the header shows only a search link, so the page has its own search box.

## What matches

The query goes through Postgres `websearch_to_tsquery('english', q)`, which never errors and accepts `"a phrase"`, `OR` and `-word`. Queries are trimmed and cut to 200 characters. A query made only of stop words ("the") finds nothing.

- **Articles:** published, with an author who has a username. An article matches through its own `searchVector` (title weight A, body weight B), its topic's (title and summary) or a tag's (name and slug). All three are generated, GIN-indexed columns; see [database.md](database.md).
- **Ranking:** `ts_rank` on the article, plus 0.5 for a topic match and 0.3 for a tag match, then newest first. Tune `TOPIC_BOOST` and `TAG_BOOST` in [`lib/search/public.ts`](../apps/web/lib/search/public.ts).
- **Topics** (up to 5) and **tags** with published articles (up to 8) are listed above the articles and link to the topic page and the tag-filtered feed.
- 20 articles per page. **Load more** links to `?q=…&page=n`, which renders every result so far and jumps to `#item-<n>`, exactly like the [home feed](feed.md#load-more), up to page 10.

## Snippets

`ts_headline` picks up to two fragments of the body, with fenced code and diagrams removed first. Matches are wrapped in the control characters U+0001 and U+0002 instead of HTML. `parseSnippet()` in [`lib/search/query.ts`](../apps/web/lib/search/query.ts) strips the remaining Markdown and splits on those markers, and the page renders the parts as text with `<mark>` around hits. Nothing from an article body is ever rendered as HTML.

## Caching

`search(q)` is a `"use cache"` function (`cacheLife("minutes")`) tagged `feed`, so publishing or archiving through the admin app refreshes it like the feed. Result pages are `noindex`.

## Suggestions while typing

`SearchInput` ([`components/search-input.tsx`](../apps/web/components/search-input.tsx)), in the header and on the search page, asks `GET /api/search/suggest?q=…` 200 ms after typing stops (from 2 characters) and shows the answer in the browser's own `<datalist>`, so keyboard and screen-reader support come for free. Picking a suggestion submits the search. Without JavaScript it's a plain search box.

The route returns `{ "suggestions": string[] }`: up to 6 titles, matching topics first, then published articles. Every word is matched as a prefix (`fan ou` → `fan & ou:*`); only letters and digits reach `to_tsquery`. Answers are cached for minutes on the server (`feed` tag) and for 60 seconds in the browser. The route is public and not rate limited: it reads only public, indexed, cached data.

## Later

- Typo tolerance (#47).

## Tests

- `lib/search/query.test.ts`: query and page parsing, URLs, snippet cleaning, prefix queries.
- `lib/search/public.db.test.ts` (real database, `TEST_DATABASE_URL`): ranking, drafts left out, topic and tag matches, snippets, paging, suggestions, empty queries.
