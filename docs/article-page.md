# Article page

The public page for a published article, at **`/@username/slug`**. PRD §5.3, issue #18, designs `article-*` in [`design/`](design/README.md). Follow (#27) is added to this page by its own issue.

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

## Reactions

**Like**, **Insightful** and **Save** (bookmark), one each per reader, plus **Share** (issue #23). Code: `components/article/reaction-bar.tsx`, `lib/articles/reactions.ts` and `app/api/articles/[id]/reactions/route.ts`.

The page is cached for everyone, so the bar loads live counts and the reader's own state in the browser:

- `GET /api/articles/{id}/reactions` → `{ counts: { LIKE, INSIGHTFUL, SAVE }, mine: { ... }, signedIn }`. Public, `no-store`; 404 unless the article is published.
- `POST /api/articles/{id}/reactions` with `{ "kind": "LIKE" | "INSIGHTFUL" | "SAVE", "on": true | false }` → the fresh state. Needs a username (401/403 otherwise), same-origin only (`proxy.ts`), rate limited by the `reaction` policy (60 a minute per user), 400 for a bad body, 404 unless published.

The request **sets** a state instead of toggling, and inserts use `ON CONFLICT DO NOTHING`, so repeats and races between tabs can't double count. The bar updates at once and sends one request at a time per button until the server matches the last click, so rapid toggling ends where the reader left it. A failed request puts the button back and says why. Signed-out readers who click get a "Sign in" link that brings them back to the article.

Share uses the Web Share API where there is one (mostly phones), otherwise copies the canonical link.

Reacting doesn't revalidate the page cache: only the bar's numbers are live, and the "Other approaches" card counts can lag (PRD §5.3 allows that).

## Comments

Threaded comments with one level of replies (PRD §5.6, issue #24), under "Other approaches". Code: `components/article/comments.tsx`, `lib/articles/comments.ts` and the routes below.

Like reactions, the thread loads in the browser, since the page is cached for everyone. **Every change answers with the article's fresh thread**, so the client just replaces its copy:

| Request | Does | Limits |
| --- | --- | --- |
| `GET /api/articles/{id}/comments` | `{ comments, count, signedIn }`. Public, `no-store`. 404 unless published | |
| `POST /api/articles/{id}/comments` with `{ "body", "parentId"? }` | posts a comment, or a reply to a top-level comment; 201 | `comment` policy (10 a minute) |
| `PATCH /api/comments/{id}` with `{ "body" }` | edits your own comment, marks it edited | `comment` policy |
| `DELETE /api/comments/{id}` | deletes your own comment (repeat-safe) | |
| `POST /api/comments/{id}/like` with `{ "on": true \| false }` | sets your like (repeat-safe, `ON CONFLICT DO NOTHING`) | `reaction` policy |

All writes need a username (401/403 otherwise) and are same-origin only (`proxy.ts`). Errors are `{ error, message }`: `empty`/`too_long`/`bad_parent` 400, `not_yours` 403, `not_found` 404, `not_editable` 409. Comments are at most 5,000 characters.

- **Rendering:** `renderCommentMarkdown()` from `@needcode/markdown` on each read (bold, italic, code, links; see [markdown.md](markdown.md#comments)). The raw Markdown is only sent back for the reader's own comments, to fill the edit box.
- **One level:** a reply's parent must be a visible top-level comment on the same article.
- **Deleting** is a soft delete (`deletedAt`). A deleted comment with replies shows "This comment was deleted." and its replies stay readable; one without replies disappears.
- **Hidden** comments (`hiddenAt`, set by moderators in the admin app) show "This comment was hidden by a moderator." with no author or body, and can't be liked, edited or replied to.
- **Deleted accounts** show as "Deleted user" with no profile link. Banned users count as signed out, so they can't comment.
- `count` is the number of visible comments.

The whole thread loads at once; add paging if an article reaches thousands of comments.

Articles and other people's comments have a **Report** button that sends them to the moderation queue; see [moderation.md](moderation.md).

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
| `user:<userId>` | the author's name, avatar, bio or location changes, they earn a badge, or the account is deleted or banned (also refreshes their [profile](profile.md)) |
| `profile-path:<username>` | a profile address that was visited before the username existed (see [profile.md](profile.md)) |

The tag helpers are `articleTags` in `lib/articles/public.ts`. Reaction counts on the "Other approaches" cards can lag until one of these is revalidated (PRD §5.3 allows that).

## Tests

`lib/articles/public.db.test.ts` (real database, CI's database job): only published articles are shown, username matching, deleted authors, other approaches and their order, next in track, badges, cache tags. `lib/articles/excerpt.test.ts` covers the meta description. `lib/articles/comments.db.test.ts` covers threading, deleted parents, hidden comments, likes, edits and XSS; `app/api/articles/[id]/comments/route.test.ts` covers auth, rate limiting and validation. `lib/articles/reactions.db.test.ts` covers counts, idempotency and races; `app/api/articles/[id]/reactions/route.test.ts` covers auth, rate limiting and validation.

## Possible next steps

- **True 404 status:** load the header's account area in the browser (for example from a small `/api/me` route) instead of reading the session cookie in the root layout. Every page could then be fully static, and this route could use `ensureStatic = "navigation"`.
- **Store the rendered HTML:** the page renders Markdown on each cache miss. Rendering when an article is published and reading `Article.bodyHtml` (plus stored headings) would make cache misses cheaper. It isn't needed at this size.
