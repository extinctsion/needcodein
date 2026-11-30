# Series

A series groups an author's published articles into ordered parts, such as "Designing a chat app, parts 1–4" (#38).

## For authors

**Dashboard › Series** (`/dashboard/series`) lists your series. You can:

- create a series with a title (up to 100 characters), rename it or delete it. Deleting a series doesn't touch its articles: they stay published, just no longer grouped.
- add one of your published articles that isn't in a series yet. It becomes the last part.
- move a part up or down, or remove it.

An article can be in one series at a time. Only published articles can be added, and series changes don't go through review: they change no article text.

## For readers

When a series has at least two published parts, each part's page shows a "Series · Part n of m" card after the article. It lists every published part in order and links to the previous and next part. Archived parts drop out of the list.

## Code

| Where | What |
| --- | --- |
| `packages/db` | `Series` model; `Article.seriesId` and `seriesPosition` (migration `20261130090000_series`). |
| `apps/web/lib/series.ts` | Create, rename, delete, add, remove and move. Each takes the signed-in author's id and only touches their own series and articles. |
| `apps/web/app/dashboard/series` | The page and its server action. |
| `apps/web/lib/articles/public.ts` | Loads the series for the article page and tags the page `series:<id>`. |

## Caching

Each part's article page is cached with the `series:<id>` tag. Every change from the dashboard refreshes that tag, plus the `article:<id>` tag of an article that was just added or removed.

Admin changes don't refresh the other parts yet. If an admin archives a part, the other parts can keep listing it until their cache expires (a day).
