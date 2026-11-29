# Search

`/search?q=…`, from the header's search box (PRD §5.2). Issue #22. On phones the header shows only a search link, so the page has its own search box.

## What matches

The query goes through Postgres `websearch_to_tsquery('english', q)`, which never errors and accepts `"a phrase"`, `OR` and `-word`. Queries are trimmed and cut to 200 characters. A query made only of stop words ("the") finds nothing.

- **Articles:** published, with an author who has a username. An article matches through its own `searchVector` (a generated column: title weight A, body weight B, GIN-indexed; see the init migration), its topic's title and summary, or a tag's name or slug.
- **Ranking:** `ts_rank` on the article, plus 0.5 for a topic match and 0.3 for a tag match, then newest first. Tune `TOPIC_BOOST` and `TAG_BOOST` in [`lib/search/public.ts`](../apps/web/lib/search/public.ts).
- **Topics** (up to 5) and **tags** with published articles (up to 8) are listed above the articles and link to the topic page and the tag-filtered feed.
- The top 20 articles are shown. There is no "Load more" yet.

## Snippets

`ts_headline` picks up to two fragments of the body, with fenced code and diagrams removed first. Matches are wrapped in the control characters U+0001 and U+0002 instead of HTML. `parseSnippet()` in [`lib/search/query.ts`](../apps/web/lib/search/query.ts) strips the remaining Markdown and splits on those markers, and the page renders the parts as text with `<mark>` around hits. Nothing from an article body is ever rendered as HTML.

## Caching

`search(q)` is a `"use cache"` function (`cacheLife("minutes")`) tagged `feed`, so publishing or archiving through the admin app refreshes it like the feed. Result pages are `noindex`.

## Later

- Debounced suggestions in the header (optional in #22).
- Typo tolerance (#47).
- Topic and tag vectors are computed per query. Fine for hundreds of rows; add generated columns with GIN indexes if those tables grow into the thousands.

## Tests

- `lib/search/query.test.ts`: query parsing and snippet cleaning.
- `lib/search/public.db.test.ts` (real database, `TEST_DATABASE_URL`): ranking, drafts left out, topic and tag matches, snippets, empty queries.
