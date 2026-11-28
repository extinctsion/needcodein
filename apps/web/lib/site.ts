// Site-wide values used in metadata. Brand files live in `public/` (copied from docs/design/brand).

export const SITE_NAME = "needcode";
export const SITE_DESCRIPTION = "An open-source community for system design and DSA articles.";

export const OG_IMAGE = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: "needcode: system design and DSA, written by the community",
} as const;

const DEFAULT_SITE_URL = "http://localhost:3000";

/**
 * Absolute base URL for metadata (Open Graph images, canonical links).
 * Reads `APP_URL`; falls back to localhost when it is unset or not a valid http(s) URL.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): URL {
  const raw = env.APP_URL?.trim();
  if (raw) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" || url.protocol === "http:") return url;
    } catch {
      // fall through to the default
    }
  }
  return new URL(DEFAULT_SITE_URL);
}
