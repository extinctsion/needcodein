# Profiles and settings

Issue #26, PRD §5.5. Design: `docs/design/screens/profile.png` and `profile-mobile.png`.

## Public profile: `/@username`

Served by `app/u/[username]/page.tsx` through a rewrite in `next.config.ts`, like articles. `/u/username` redirects permanently to `/@username`. Deleted and banned users have no profile (404).

The page shows:

- **Header:** avatar, name, `@username`, bio, location, join month, links (GitHub, LinkedIn, website) and stats: published articles, featured articles, reactions on published articles, and followers. The owner sees **Edit profile**; everyone else sees **Follow** (see [feed.md](feed.md#following-people-and-tags)).
- **Badges:** every badge in the `Badge` table. Earned ones come first (Featured Author leads) with a count; badges not earned yet are greyed out. Featured Author links to the published articles that earned it.
- **Tabs** (`?tab=comments`, `?tab=bookmarks`): Posts (featured first, then newest), Comments (visible comments on published articles), and Bookmarks. Each lists up to 30 items.

### Bookmarks are private

The Bookmarks tab and its data are rendered only when the session user is the profile's owner. The check runs on the server inside `ProfileTabs`, and `loadBookmarks()` is never cached. If anyone else asks for `?tab=bookmarks`, they get Posts.

### Caching

`getProfile()`, `getProfilePosts()` and `getProfileComments()` (`lib/profile/public.ts`) are `"use cache"` with `cacheLife("minutes")`, so new reactions, followers and comments show within minutes. They are tagged `user:<userId>` (and posts also `feed`), so the tags the admin app already revalidates for articles and badges refresh the profile too (see [article-page.md](article-page.md#caching)). `profile-path:<username>` covers an address that was cached as "not found".

The tabs read `searchParams` and the session, so they stream in under `<Suspense>`. The header and badges are part of the cached page.

## Settings: `/settings`

For signed-in users who have a username. It edits name, bio, location, links and theme. The server action `saveSettings` (`app/settings/actions.ts`) validates everything again with `parseSettingsForm()` (`lib/profile/settings.ts`):

- Text is trimmed, whitespace is collapsed, and empty values become null. Limits: name 60, bio 200, location 60.
- Links must be http(s) with no credentials and at most 200 characters, and "https://" is added when missing. GitHub must be on `github.com` and LinkedIn on `linkedin.com` (subdomains allowed). Profile links are rendered with `rel="me nofollow ugc noopener"`.

After saving, `updateTag()` refreshes `user:<id>` and `profile-path:<username>`, so the profile and the author box on articles update at once.

### Theme

`User.themePreference` is the signed-in user's choice. Saving settings also sets the `theme` cookie on that device ("System" clears it). At Google sign-in, a saved Light or Dark preference is written to the cookie; System leaves the device's cookie alone. The footer toggle only changes the cookie on that device.

### Delete account

At the bottom of settings. Typing your username confirms it; the server action `deleteMyAccount` checks it again, then runs `deleteAccount()` (`lib/profile/delete-account.ts`) in one transaction:

- **Cleared** on the `User` row: email, Google ID, name, avatar, bio, location, links; role goes back to `USER`, theme to System; `deletedAt` is set.
- **Removed**: every session (web and admin), follows in both directions, tag follows, bookmarks, notifications and track progress.
- **Withdrawn**: unpublished articles (draft, submitted, in review, changes requested) are archived, and pending edits to live articles are dropped, so nothing is published without its author.
- **Kept**: published articles (featured ones too), comments, reactions, comment likes, reports and uploaded images. They render as "Deleted user" with no profile link or avatar. The username stays on the row, so it can't be claimed again.

Signing in with the same Google account afterwards creates a new account. The action then refreshes `user:<id>`, `feed` and `profile-path:<username>`, clears the session cookie and goes home.

## Not here yet

- Changing usernames, with redirects from the old one: #41.
- Lists of followers and followed accounts.
- Uploading an avatar: the Google picture is used.
- Pagination beyond 30 items per tab.
