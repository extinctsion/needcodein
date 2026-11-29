import { safeEqual, sha256Hex } from "@/lib/auth/tokens";

// The contract for POST /api/revalidate, called by admin.needcode.in. See docs/revalidate-api.md.

/** Per list. One admin action touches a handful of tags; this only stops abuse. */
export const MAX_ITEMS = 100;
/** Next.js refuses longer cache tags. */
export const MAX_TAG_LENGTH = 256;
export const MAX_PATH_LENGTH = 1024;

export type RevalidateRequest = { paths: string[]; tags: string[] };

/**
 * True when `authorization` is `Bearer <secret>`. Compares hashes so neither the content nor the
 * length of the secret leaks through timing. An empty secret never matches.
 */
export function isAuthorized(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || !authorization?.startsWith("Bearer ")) return false;
  return safeEqual(sha256Hex(authorization.slice("Bearer ".length)), sha256Hex(secret));
}

function stringList(
  value: unknown,
  name: string,
  check: (item: string) => string | null,
): string[] | string {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return `${name} must be an array of strings.`;
  if (value.length > MAX_ITEMS) return `${name} can hold at most ${MAX_ITEMS} items.`;
  for (const item of value) {
    if (typeof item !== "string") return `${name} must be an array of strings.`;
    const problem = check(item);
    if (problem) return `${name}: ${problem}`;
  }
  return [...new Set(value as string[])];
}

/** Validates `{ paths?: string[], tags?: string[] }`. Returns the request or an error message. */
export function parseRevalidateBody(
  body: unknown,
): { ok: true; value: RevalidateRequest } | { ok: false; message: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, message: "Send a JSON object with paths and/or tags." };
  }
  const { paths: rawPaths, tags: rawTags } = body as Record<string, unknown>;
  const paths = stringList(rawPaths, "paths", (path) =>
    !path.startsWith("/") || path.startsWith("//")
      ? `"${path.slice(0, 50)}" must start with a single "/".`
      : path.length > MAX_PATH_LENGTH
        ? `each path is at most ${MAX_PATH_LENGTH} characters.`
        : null,
  );
  if (typeof paths === "string") return { ok: false, message: paths };
  const tags = stringList(rawTags, "tags", (tag) =>
    tag.length === 0 || tag.length > MAX_TAG_LENGTH
      ? `each tag is 1 to ${MAX_TAG_LENGTH} characters.`
      : null,
  );
  if (typeof tags === "string") return { ok: false, message: tags };
  if (paths.length === 0 && tags.length === 0) {
    return { ok: false, message: "Send at least one path or tag." };
  }
  return { ok: true, value: { paths, tags } };
}
