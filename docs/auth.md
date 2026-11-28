# Sign-in and sessions

needcode.in uses its own Google sign-in (OAuth 2.0 authorization code flow with PKCE and OpenID Connect) and database sessions. There is no auth library: the code is small and lives in [`apps/web/lib/auth/`](../apps/web/lib/auth/). PRD §5.1 and §8.4.

## Flow

1. **Start**: a link to `GET /api/auth/google?next=/path`. The handler creates a random `state`, `nonce` and PKCE `code_verifier`, stores them with `next` in a short-lived cookie (`needcode_oauth`, 10 minutes, httpOnly) and redirects to Google with the S256 `code_challenge`.
2. **Callback**: Google redirects to `GET /api/auth/google/callback`. The handler:
   - checks `state` against the cookie in constant time, then deletes the cookie (single use);
   - exchanges the code with the `code_verifier` and client secret;
   - verifies the ID token: RS256 signature against Google's JWKS (cached per `Cache-Control`), issuer, audience (and `azp` for multiple audiences), expiry and issue time (60 s clock skew), `nonce`, and `email_verified`;
   - finds or creates the `User` by Google's `sub` (see below);
   - creates a `Session` and sets the session cookie, then redirects to `next`.
3. **Sign out**: a form `POST /api/auth/sign-out`. With `scope=all` it deletes every `WEB` session of the user ("sign out of all devices"). Admin-app sessions are left alone.

Errors land on `/sign-in?error=<code>` with a friendly message: `cancelled`, `expired`, `failed`, `banned`, `email_conflict`, `unavailable` (Google not configured). The reason for a `failed` sign-in is logged on the server, never the token.

`next` only accepts a path on this site (`/write`, `/@ada?tab=posts`). Absolute URLs, `//host`, `/\host`, control characters and `/api/*` fall back to `/`, so the flow can't be used as an open redirect.

## Users

- Matched by `googleSub`, Google's stable ID. The email is refreshed on each sign-in. Name and avatar are only filled in when empty, so profile edits stick.
- A user row with the same email and no `googleSub` (for example created by an admin) is linked on first sign-in.
- An email already linked to another Google account is refused (`email_conflict`).
- Banned users (`bannedAt`) can't sign in, and their existing sessions stop working.
- New users have no `username` yet: onboarding picks one (#12).

## Sessions

- The cookie holds a random 256-bit token. The `Session.id` is its **SHA-256 hash**, so a database leak can't be replayed as cookies.
- Lifetime: 30 days, not extended. `lastSeenAt`, `userAgent` and `ip` are recorded (`lastSeenAt` at most once an hour).
- A session is rejected, and its row deleted, when it has expired or its user is banned or deleted. Sessions with `app = ADMIN` are never accepted by this site.
- Cookie: `httpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`. In production it is `Secure` and named `__Host-needcode_session`: the `__Host-` prefix makes the browser keep it on needcode.in only, so it is never sent to admin.needcode.in. In local development (plain http) it is `needcode_session` without `Secure`.
- Server code reads the session with `getCurrentSession()` from `lib/auth/server.ts`. It reads cookies, so render anything that uses it inside `<Suspense>` (the header does this in the root layout); the rest of the page stays prerendered. `requireUser()` and role checks come with #11.

## CSRF

State-changing auth routes are POST only and check that `Origin` matches the site (or, with no `Origin`, that `Sec-Fetch-Site` is `same-origin`). Other origins, including subdomains, get 403. The site-wide check comes with #13.

## Setting up Google

1. Google Cloud Console → APIs & Services → Credentials → **Create OAuth client ID** → Web application.
2. Authorised redirect URIs: `http://localhost:3000/api/auth/google/callback` for development, `https://<site>/api/auth/google/callback` for production.
3. Put the client ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (see `.env.example`).

`GOOGLE_REDIRECT_URI` is optional. Without it the callback URL is built from the site URL (`APP_URL`, or Netlify's deploy URL), which is what deploy previews need. Google does not accept wildcard redirect URIs, so a preview can only finish Google sign-in if its URL is added to the dev client; otherwise use the dev login (#11) locally.

## Tests

`pnpm --filter @needcode/web test` covers PKCE, ID-token checks (bad signature, `alg`, issuer, audience, expiry, nonce, unverified email), cookie options, safe redirects, the origin check, the session lifecycle and the whole callback with Google and the database faked.
