# Security baseline

Shared protections for needcode.in: response headers, the Content Security Policy, the CSRF origin check and rate limiting. PRD §8.4. Sign-in and sessions are in [`auth.md`](auth.md). To report a vulnerability, see [`SECURITY.md`](../SECURITY.md).

The code is public, so every check here runs on the server and must stay safe to read.

## Response headers

Set on every route by `headers()` in [`apps/web/next.config.ts`](../apps/web/next.config.ts), from [`lib/security/headers.ts`](../apps/web/lib/security/headers.ts):

| Header | Value |
| --- | --- |
| `Content-Security-Policy` | See below |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` (not in `next dev`) |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` (for old browsers; CSP `frame-ancestors` does the same) |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | camera, microphone, geolocation, payment, USB and Topics all off |
| `Cross-Origin-Opener-Policy` | `same-origin` |

`X-Powered-By` is turned off. HSTS has no `preload`: adding needcode.in to browser preload lists is hard to undo, so decide it separately.

### Content Security Policy

| Directive | Allows | Why |
| --- | --- | --- |
| `default-src` | `'self'` | |
| `script-src` | `'self' 'unsafe-inline'` (+ `'unsafe-eval'` in `next dev`) | See "Why not nonces" |
| `style-src` | `'self' 'unsafe-inline'` | React `style` props, Mermaid's inline SVG styles |
| `img-src` | `'self' data: blob:`, `R2_PUBLIC_URL`, `https://lh3.googleusercontent.com` | Our images, uploads being previewed, Google avatars |
| `connect-src` | `'self'`, `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` (+ `ws:` in `next dev`) | Presigned uploads go straight to R2 |
| `media-src` | `'self'`, `R2_PUBLIC_URL` | |
| `font-src` | `'self'` | Fonts are self-hosted by `next/font` |
| `form-action` | `'self' https://accounts.google.com` | Sign-in redirects to Google |
| `frame-src` | `'none'` | No embeds yet |
| `frame-ancestors` | `'none'` | Nobody may frame the site |
| `object-src` | `'none'` | |
| `base-uri` | `'self'` | |
| | `upgrade-insecure-requests` (not in `next dev`) | |

The R2 origins come from `R2_PUBLIC_URL` and `R2_ACCOUNT_ID` (or `R2_ENDPOINT`, when set), and are left out when unset or malformed. `headers()` runs at **build time**, so those variables must be available to the build (on Netlify, the Builds scope), and changing them needs a rebuild. Uploads use **path-style** presigned URLs (`https://<account>.r2.cloudflarestorage.com/<bucket>/<key>`) to match `connect-src`, and the bucket needs a CORS rule allowing `PUT` from our origins ([`media.md`](media.md#setting-up-r2)).

Adding a third party (an embed, analytics, a CDN) means adding its exact origin to the directive it needs, in `headers.ts`, with a test.

#### Why not nonces

A nonce-based policy (`'nonce-…' 'strict-dynamic'`, no `'unsafe-inline'`) is stronger against injected scripts, but Next.js can only add nonces to pages rendered per request. That rules out the static, partially prerendered and ISR pages the site depends on (PRD §5.3, §10 performance targets). So `script-src` allows inline scripts, and the defence against XSS is upstream: all rendered Markdown goes through rehype-sanitize, and `dangerouslySetInnerHTML` is never used with user input. The rest of the policy still limits what an injected script could do: it can't load scripts from other origins, send data anywhere but our own origin and R2, submit forms off-site, or be framed.

If this trade-off changes, the options are: nonces from `proxy.ts` with dynamic rendering for signed-in pages only, or Next's experimental SRI (`experimental.sri`) once it covers inline scripts.

## CSRF: the origin check

Every request that can change something must come from this site.

- **Route handlers under `/api`:** [`proxy.ts`](../apps/web/proxy.ts) runs before them and refuses any request whose method isn't `GET`, `HEAD` or `OPTIONS` unless its `Origin` is this site (or, with no `Origin`, `Sec-Fetch-Site: same-origin`). Refused requests get `403 { "error": "cross_site" }`. The check is `rejectCrossSiteRequest()` in [`lib/security/csrf.ts`](../apps/web/lib/security/csrf.ts), using `isSameOriginRequest()` from `lib/auth/request.ts`. Handlers that already call `isSameOriginRequest()` themselves keep doing so as a second layer.
- **Server actions:** Next.js refuses them when `Origin` doesn't match the host. Don't set `serverActions.allowedOrigins` without a security review.
- **GET never changes state.** Sign-out, for example, is a form `POST`.
- Session cookies are also `SameSite=Lax` ([`auth.md`](auth.md#sessions)).

Routes called by other servers authenticate with a shared secret instead of cookies, so they are exempt. They are listed in `CROSS_ORIGIN_API_ROUTES` in `csrf.ts`:

| Route | Caller | Authentication |
| --- | --- | --- |
| `POST /api/revalidate` | admin.needcode.in ([revalidate-api.md](revalidate-api.md)) | `REVALIDATE_SECRET` |

## Rate limiting

Limits are counted in Postgres (`RateLimit` table), so they hold across every Netlify function instance with no extra service. Each policy is a fixed window: the first request opens it, and each request in it adds one, in a single atomic upsert (`consumeRateLimit()` in `@needcode/db`). Requests over the limit still count, so retrying early doesn't help.

Over the limit, route handlers answer **`429 Too Many Requests`** with **`Retry-After: <seconds>`** and `{ "error": "rate_limited", "message", "retryAfter" }`. Routes the browser navigates to (sign-in) get a small HTML page instead of JSON, with the same status and header. Server actions return the message as a form error.

Policies, in [`lib/security/rate-limit.ts`](../apps/web/lib/security/rate-limit.ts):

| Policy | Limit | Counted per | Used by |
| --- | --- | --- | --- |
| `auth` | 30 / 10 min | IP | `GET /api/auth/google`, its callback, `POST /api/auth/dev-login` |
| `usernameCheck` | 60 / min | user | `GET /api/username-availability` |
| `usernameClaim` | 10 / 10 min | user | the onboarding action |
| `comment` | 10 / min | user | comments (#24) |
| `reaction` | 60 / min | user | reactions, bookmarks, comment likes (#23) |
| `follow` | 30 / min | user | follow and unfollow people and tags (#27) |
| `progress` | 60 / min | user | marking track topics complete (#29) |
| `report` | 10 / hour | user | reports (#25) |
| `upload` | 30 / hour | user | `POST /api/uploads` ([`media.md`](media.md)) |
| `draftSave` | 120 / min | user | editor autosave and "Save draft" ([`editor.md`](editor.md)) |
| `tagProposal` | 10 / day | user | saves that propose new tags ([`articles.md`](articles.md)) |
| `submit` | 20 / hour | user | submitting for review ([`articles.md`](articles.md)) |
| `preview` | 60 / min | user | editor preview ([`editor.md`](editor.md)) |
| `revalidate` | 300 / min | IP | `POST /api/revalidate` ([`revalidate-api.md`](revalidate-api.md)) |

Using it:

```ts
// Route handler
const user = await requireOnboardedUser();
const limited = await rateLimitRequest(request, "comment", { userId: user.id });
if (limited) return limited;

// Server action
const limit = await checkRateLimit("report", { userId: user.id });
if (!limit.ok) return { error: retryMessage(limit.retryAfterSeconds) };
```

Count signed-in actions per user, and signed-out ones per IP. Check the limit after authentication but before any expensive work or outside call.

Details:

- **IP addresses are never stored.** The key holds an HMAC of the address keyed with `SESSION_SECRET`. The address comes from Netlify's `x-nf-client-connection-ip` header (see `clientIp()`).
- **Fails open.** If the database errors, the request is allowed and the error logged, so a limiter problem can't take the site down. The database being down breaks those routes anyway.
- **Pruning.** About 1 call in 100 also deletes counters older than a day. No cron job needed.
- The admin app can use `consumeRateLimit()` from `@needcode/db` with its own key prefix (e.g. `admin-auth:`).

Known limits, worth revisiting if abuse shows up: a fixed window allows up to twice the limit across a window boundary; IPv6 users are counted per full address, not per /64; many users behind one NAT share the `auth` limit. Netlify's own rate-limiting rules (on paid plans) or Cloudflare in front of the site could add a cheaper first layer later.
