// Security headers for every response, set from next.config.ts. See docs/security.md.
// Plain module (no "server-only"): next.config.ts imports it at build time.

type Env = Record<string, string | undefined>;

/** Google profile pictures, used as avatars until a user uploads their own. */
export const GOOGLE_AVATAR_ORIGIN = "https://lh3.googleusercontent.com";

function originOf(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

/** Where images are served from (`R2_PUBLIC_URL`, e.g. https://media.needcode.in). */
export function mediaOrigin(env: Env): string | undefined {
  return originOf(env.R2_PUBLIC_URL);
}

/**
 * Where the browser PUTs uploads with a presigned URL: R2's S3 endpoint for our account
 * (path-style, `https://<account>.r2.cloudflarestorage.com/<bucket>/<key>`), or `R2_ENDPOINT`
 * when set (another S3-compatible store, e.g. for local development).
 */
export function r2UploadOrigin(env: Env): string | undefined {
  const override = originOf(env.R2_ENDPOINT);
  if (override) return override;
  const account = env.R2_ACCOUNT_ID?.trim();
  if (!account || !/^[a-z0-9]+$/i.test(account)) return undefined;
  return `https://${account}.r2.cloudflarestorage.com`;
}

function sources(...values: (string | false | undefined)[]): string {
  return values.filter(Boolean).join(" ");
}

/**
 * The Content Security Policy. Only our own origin, our R2 bucket and Google sign-in.
 *
 * Scripts use `'unsafe-inline'` rather than nonces: nonces need every page rendered per request,
 * which rules out the static and partially prerendered pages (and ISR) the site relies on.
 * Everything else, in particular `connect-src`, `form-action`, `frame-ancestors` and
 * `object-src`, is tight, and user content is sanitized before it is rendered (rehype-sanitize).
 */
export function contentSecurityPolicy(env: Env = process.env): string {
  const isDev = env.NODE_ENV === "development";
  const media = mediaOrigin(env);
  const upload = r2UploadOrigin(env);

  const directives: Record<string, string> = {
    "default-src": "'self'",
    // React needs eval in development only, for error overlays and stack traces.
    "script-src": sources("'self'", "'unsafe-inline'", isDev && "'unsafe-eval'"),
    "style-src": "'self' 'unsafe-inline'",
    "img-src": sources("'self'", "data:", "blob:", media, GOOGLE_AVATAR_ORIGIN),
    "font-src": "'self'",
    "connect-src": sources("'self'", upload, isDev && "ws:"),
    "media-src": sources("'self'", media),
    "frame-src": "'none'",
    "worker-src": "'self' blob:",
    "manifest-src": "'self'",
    "object-src": "'none'",
    "base-uri": "'self'",
    // Sign-in starts with a redirect to Google; some browsers check form-action on redirects.
    "form-action": "'self' https://accounts.google.com",
    "frame-ancestors": "'none'",
  };

  const policy = Object.entries(directives).map(([name, value]) => `${name} ${value}`);
  // Plain-http localhost would break if upgraded.
  if (!isDev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

export type Header = { key: string; value: string };

/** Headers for every route. HSTS only outside development, so localhost stays on plain http. */
export function securityHeaders(env: Env = process.env): Header[] {
  const headers: Header[] = [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(env) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Old browsers that ignore frame-ancestors.
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "X-DNS-Prefetch-Control", value: "on" },
  ];
  if (env.NODE_ENV !== "development") {
    // Two years. Not `preload`: that is a separate, hard-to-undo decision for needcode.in.
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains",
    });
  }
  return headers;
}
