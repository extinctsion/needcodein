# Sign-in and sessions

needcode.in uses its own Google sign-in (OAuth 2.0 authorization code flow with PKCE and OpenID Connect) and database sessions. There is no auth library: the code is small and lives in [`apps/web/lib/auth/`](../apps/web/lib/auth/). PRD §5.1 and §8.4.

## Flow

1. **Start**: a link to `GET /api/auth/google?next=/path`. The handler creates a random `state`, `nonce` and PKCE `code_verifier`, stores them with `next` in a short-lived cookie (`needcode_oauth`, 10 minutes, httpOnly) and redirects to Google with the S256 `code_challenge`.
2. **Callback**: Google redirects to `GET /api/auth/google/callback`. The handler:
   - checks `state` against the cookie in constant time, then deletes the cookie (single use);
   - exchanges the code with the `code_verifier` and client secret;
   - verifies the ID token: RS256 signature against Google's JWKS (cached per `Cache-Control`), issuer, audience (and `azp` for multiple audiences), expiry and issue time (60 s clock skew), `nonce`, and `email_verified`;
   - finds or creates the `User` by Google's `sub` (see below);
   - creates a `Session` and sets the session cookie, then redirects to `next`, or to `/onboarding?next=…` when the user has no username yet.
3. **Sign out**: a form `POST /api/auth/sign-out`. With `scope=all` it deletes every `WEB` session of the user ("sign out of all devices"). Admin-app sessions are left alone.

Starting sign-in, the callback and the dev login are rate limited per IP (30 per 10 minutes, [`security.md`](security.md#rate-limiting)); over the limit they answer `429` with `Retry-After`.

Errors land on `/sign-in?error=<code>` with a friendly message: `cancelled`, `expired`, `failed`, `banned`, `email_conflict`, `unavailable` (Google not configured). The reason for a `failed` sign-in is logged on the server, never the token.

`next` only accepts a path on this site (`/write`, `/@ada?tab=posts`). Absolute URLs, `//host`, `/\host`, control characters and `/api/*` fall back to `/`, so the flow can't be used as an open redirect.

## Users

- Matched by `googleSub`, Google's stable ID. The email is refreshed on each sign-in. Name and avatar are only filled in when empty, so profile edits stick.
- A user row with the same email and no `googleSub` (for example created by an admin) is linked on first sign-in.
- An email already linked to another Google account is refused (`email_conflict`).
- Banned users (`bannedAt`) can't sign in, and their existing sessions stop working.
- New users have no `username` yet: the callback sends them to [onboarding](#onboarding-choosing-a-username) first.

## Sessions

- The cookie holds a random 256-bit token. The `Session.id` is its **SHA-256 hash**, so a database leak can't be replayed as cookies.
- Lifetime: 30 days, not extended. `lastSeenAt`, `userAgent` and `ip` are recorded (`lastSeenAt` at most once an hour).
- A session is rejected, and its row deleted, when it has expired or its user is banned or deleted. Sessions with `app = ADMIN` are never accepted by this site.
- Cookie: `httpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`. In production it is `Secure` and named `__Host-needcode_session`: the `__Host-` prefix makes the browser keep it on needcode.in only, so it is never sent to admin.needcode.in. In local development (plain http) it is `needcode_session` without `Secure`.

## Checking who is signed in

Use the helpers in `lib/auth/server.ts` from server components, server actions and route handlers. **Every permission check runs on the server**; hiding a button is not protection.

| Helper | Returns | When it fails |
| --- | --- | --- |
| `getCurrentUser()` | `{ id, username, name, avatarUrl, role }` or `null` | never |
| `requireUser()` | the user | throws `AuthError` 401 |
| `requireRole("REVIEWER")` | the user, if their role is at least the one given (`USER` < `REVIEWER` < `ADMIN`) | throws `AuthError` 401 (signed out) or 403 (role too low) |
| `requireUserOrRedirect("/write")` | the user | redirects to `/sign-in?next=/write` (for pages) |
| `requireOnboardedUser()` | the user, with `username` set | throws `AuthError` 401 (signed out) or 403 `username_required` |
| `requireOnboardedUserOrRedirect("/write")` | the user, with `username` set | redirects to sign-in, or to `/onboarding?next=/write` (for pages) |

Use the onboarded variants for anything that creates content under the user's name: the editor, comments, reactions.

Banned and deleted users are treated as signed out everywhere. Lookups are cached per request with React `cache`, so the header and the page share one query. The helpers read cookies, so in pages call them inside `<Suspense>`; the rest of the page stays prerendered.

Turn `AuthError` into a response with the wrappers in `lib/auth/roles.ts`:

```ts
// Route handler: 401/403 as JSON { error, message }
export const POST = withAuthErrors(async (request: NextRequest) => {
  const user = await requireRole("REVIEWER");
  // ...
});

// Server action: { ok: true, data } or { ok: false, error: "unauthenticated" | "forbidden", status }
export async function saveDraft(form: FormData) {
  "use server";
  return protectAction(async () => {
    const user = await requireUser();
    // ...
  });
}
```

Pure checks (`hasRole`, `assertUser`, `assertRole`) are in the same file for code that already has the user.

## Dev login

For local development without Google credentials. With `DEV_LOGIN_ENABLED=true` in `apps/web/.env.local` and `pnpm dev`, the sign-in page lists the seeded users and signs you in as one (`POST /api/auth/dev-login`, same-origin only). It creates a normal session, so everything else behaves as after a Google sign-in.

It only works when **both** `NODE_ENV=development` and `DEV_LOGIN_ENABLED=true`. `next build` sets `NODE_ENV=production`, so every deployed build, previews included, returns 404, whatever the flag says. The route checks `process.env.NODE_ENV` literally, which `next build` inlines, so the production bundle only contains the 404. Tests in `app/api/auth/dev-login/route.test.ts` cover this.

## Onboarding: choosing a username

New users pick a username at `/onboarding` before they can write (PRD §5.1, #12). The page prefills a free suggestion made from their Google name, then their email (`ada-lovelace`, `countess`, `ada-lovelace-2`...).

Rules (`lib/username.ts`, shared by the form and the server):

- 3–30 characters: lowercase letters, digits and single hyphens, not at the start or end (`ada`, `ada-l`, `ada99`).
- Input is trimmed and lowercased first. The database only stores lowercase (a CHECK constraint), so the unique index makes usernames unique case-insensitively.
- A reserved list (`RESERVED_USERNAMES`) blocks staff and brand names (`admin`, `needcode`), site routes (`write`, `sign-in`) and words the app uses itself (`deleted-user`). Add to it when a new top-level route is added.
- Deleted accounts keep their username, so it can't be reused to impersonate them.

While the user types, the form checks the rules in the browser and asks `GET /api/username-availability?username=…` (signed-in users only, `no-store`) whether the name is free. Submitting runs the `chooseUsername` server action, which checks everything again and sets the username with `updateMany where username IS NULL`: a username can be set only once (changing it is #41), and the unique index decides when two people claim the same name at once. It then redirects to `next`.

`/write` uses `requireOnboardedUserOrRedirect`, so a new user can't reach the editor without a username.

## CSRF

State-changing auth routes are POST only and check that `Origin` matches the site (or, with no `Origin`, that `Sec-Fetch-Site` is `same-origin`). Other origins, including subdomains, get 403. The site-wide check comes with #13.

## Setting up Google

1. Google Cloud Console → APIs & Services → Credentials → **Create OAuth client ID** → Web application.
2. Authorised redirect URIs: `http://localhost:3000/api/auth/google/callback` for development, `https://<site>/api/auth/google/callback` for production. The current list is in [`deployment.md`](deployment.md#google-oauth-redirect-uris).
3. Put the client ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (see `.env.example`).

`GOOGLE_REDIRECT_URI` is optional. Without it the callback URL is built from the site URL (`APP_URL`, or Netlify's deploy URL), which is what deploy previews need. Google does not accept wildcard redirect URIs, so a preview can only finish Google sign-in if its URL is added to the dev client; otherwise use the [dev login](#dev-login) locally.

## Tests

`pnpm --filter @needcode/web test` covers PKCE, ID-token checks (bad signature, `alg`, issuer, audience, expiry, nonce, unverified email), cookie options, safe redirects, the origin check, the session lifecycle and the whole callback with Google and the database faked.
