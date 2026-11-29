# Follows

Issue #27, PRD §5.7. Readers follow authors and tags. The **Following** sort on the home feed shows what they follow.

## API: `POST /api/follows`

Body: `{ "kind": "user" | "tag", "target": "<username or tag slug>", "on": true | false }`. Answers `{ "following": boolean }`.

| Status | When |
| --- | --- |
| 400 | bad body, or following yourself |
| 401 / 403 | signed out, or no username yet |
| 404 | no such tag, or the user doesn't exist, is banned or is deleted |
| 429 | over the `follow` rate limit (30 a minute per user) |

Same-origin only (`proxy.ts`). It is idempotent, because `Follow` and `TagFollow` are unique pairs. Following a user revalidates `profile-path:<username>`, so the follower count on their profile updates. Their articles' caches are left alone.

The logic is in `lib/follows.ts` (`setFollow`, `isFollowing`).

## Buttons

`FollowControl` (`components/follow-control.tsx`) is a server component that reads the session, so render it inside `<Suspense>`. Signed-out visitors get a **Follow** link to sign in, and users without a username go to onboarding. Signed-in users get `FollowButton`, a toggle with `aria-pressed`.

- **Profiles:** next to the stats, for everyone but the owner.
- **Tag feeds** (`/?tag=dsa`): next to the tag's heading, when the tag has articles.

## Following feed

`/?sort=following` lists articles by followed authors, or with a followed tag, newest first. It is per reader and never cached. See [feed.md](feed.md#following).

## Not yet

- "New follower" and "followed author posted" notifications: #28.
- Lists of followers and of who you follow.
