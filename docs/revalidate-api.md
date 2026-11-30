# Revalidation API

`POST /api/revalidate` lets the admin app (admin.needcode.in) refresh public pages right after a decision: publishing, featuring, archiving, an approved edit, a reordered track. Public pages are cached (`"use cache"`) until one of their tags is revalidated, so **every admin action that changes public content must call this**.

This contract is shared with `extinctsion/needcodeadmin`. Change it only in a backwards-compatible way, and update both repos together.

## Request

```http
POST https://needcode.in/api/revalidate
Authorization: Bearer <REVALIDATE_SECRET>
Content-Type: application/json

{ "tags": ["article:clx123", "topic:clx456"], "paths": ["/@riya/design-twitter"] }
```

- `REVALIDATE_SECRET` is the same value in both apps, different per deploy context ([deployment.md](deployment.md)).
- `tags` (optional): cache tags, 1–256 characters each. The tags and when to send them are in [article-page.md](article-page.md#caching) and [tracks.md](tracks.md); the helpers are `articleTags` in `apps/web/lib/articles/public.ts`. Publishing or hiding a track needs no new tag: send `track:<trackId>` and `feed` ([tracks.md](tracks.md#caching)).
- `paths` (optional): site paths starting with `/`, at most 1024 characters each. Prefer tags; paths are for pages that have no tag.
- At least one tag or path, at most 100 of each. Duplicates are dropped.

Tags expire immediately (`revalidateTag(tag, { expire: 0 })`): the next visit renders fresh content instead of a stale copy.

## Responses

| Status | Body | Meaning |
| --- | --- | --- |
| 200 | `{ "revalidated": { "paths": [...], "tags": [...] } }` | Done |
| 400 | `{ "error": "invalid_body", "message" }` | Body isn't valid JSON or breaks a rule above |
| 401 | `{ "error": "unauthorized", "message" }` | Wrong or missing secret |
| 429 | `{ "error": "rate_limited", "message", "retryAfter" }` + `Retry-After` | Over 300 calls a minute from one IP |
| 503 | `{ "error": "not_configured", "message" }` | `REVALIDATE_SECRET` isn't set on this deploy |

The admin app should retry 429 and 5xx with backoff. A failed revalidation never undoes the admin action; the page catches up when its `cacheLife` ends (days).

## Security

- The secret is compared in constant time (SHA-256 of both sides, then `timingSafeEqual`).
- The rate limit runs before the secret check, so guessing is throttled.
- Called server to server, so the route is exempt from the CSRF origin check (`CROSS_ORIGIN_API_ROUTES` in `apps/web/lib/security/csrf.ts`, see [security.md](security.md)).
- Every call is logged: refused ones as a warning, successful ones with their tags and paths.

## Example

```ts
await fetch("https://needcode.in/api/revalidate", {
  method: "POST",
  headers: {
    authorization: `Bearer ${process.env.REVALIDATE_SECRET}`,
    "content-type": "application/json",
  },
  body: JSON.stringify({ tags: [`article:${article.id}`, `topic:${article.topicId}`] }),
});
```

Code: [`apps/web/app/api/revalidate/route.ts`](../apps/web/app/api/revalidate/route.ts) and [`apps/web/lib/revalidate.ts`](../apps/web/lib/revalidate.ts). Tests: `route.test.ts` next to the route.
