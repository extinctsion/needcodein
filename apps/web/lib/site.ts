// Site-wide values used in metadata. Brand files live in `public/` (copied from docs/design/brand).

export const SITE_NAME = "needcode";
export const SITE_DESCRIPTION = "An open-source community for system design and DSA articles.";

export const OG_IMAGE = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: "needcode: system design and DSA, written by the community",
} as const;

export const PRODUCTION_URL = "https://needcodein.netlify.app";
const DEFAULT_SITE_URL = "http://localhost:3000";

function parseHttpUrl(raw: string | undefined): URL | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url;
  } catch {
    // not a URL
  }
  return undefined;
}

/**
 * Absolute base URL for metadata (Open Graph images, canonical links). First valid http(s) URL of:
 * 1. `APP_URL`, set by us.
 * 2. On Netlify deploy previews and branch deploys, `DEPLOY_PRIME_URL`, so previews link to themselves.
 * 3. On Netlify, `URL`: the site's main address (https://needcodein.netlify.app today).
 * 4. `http://localhost:3000`.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): URL {
  const isNetlifyPreview = env.CONTEXT !== undefined && env.CONTEXT !== "production";
  return (
    parseHttpUrl(env.APP_URL) ??
    (isNetlifyPreview ? parseHttpUrl(env.DEPLOY_PRIME_URL) : undefined) ??
    parseHttpUrl(env.URL) ??
    new URL(DEFAULT_SITE_URL)
  );
}
