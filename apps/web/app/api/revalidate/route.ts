import { revalidatePath, revalidateTag } from "next/cache";
import { isAuthorized, parseRevalidateBody } from "@/lib/revalidate";
import { rateLimitRequest } from "@/lib/security/rate-limit";

const NO_STORE = { "cache-control": "no-store" };

function problem(status: number, error: string, message: string) {
  return Response.json({ error, message }, { status, headers: NO_STORE });
}

/**
 * `POST /api/revalidate` with `Authorization: Bearer <REVALIDATE_SECRET>` and
 * `{ "paths": ["/@riya/design-twitter"], "tags": ["article:abc"] }` refreshes those pages now.
 *
 * - 200 `{ revalidated: { paths, tags } }`
 * - 400 `{ error: "invalid_body", message }`, 401 `{ error: "unauthorized" }`, 429 rate limited,
 *   503 `{ error: "not_configured" }` when REVALIDATE_SECRET isn't set.
 *
 * Called server to server by admin.needcode.in, so it is exempt from the CSRF origin check
 * (lib/security/csrf.ts). Keep this contract stable: see docs/revalidate-api.md.
 */
export async function POST(request: Request) {
  // Before the secret check, so guessing is throttled too.
  const limited = await rateLimitRequest(request, "revalidate");
  if (limited) return limited;

  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (!secret) {
    console.error("POST /api/revalidate called but REVALIDATE_SECRET is not set.");
    return problem(503, "not_configured", "Revalidation is not configured.");
  }
  if (!isAuthorized(request.headers.get("authorization"), secret)) {
    console.warn("POST /api/revalidate refused: wrong or missing secret.");
    return problem(401, "unauthorized", "Wrong or missing secret.");
  }

  const parsed = parseRevalidateBody(await request.json().catch(() => null));
  if (!parsed.ok) return problem(400, "invalid_body", parsed.message);

  const { paths, tags } = parsed.value;
  // Expire now rather than serve stale once: an admin decision should show on the next visit.
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  for (const path of paths) revalidatePath(path);
  console.info("POST /api/revalidate", { paths, tags });

  return Response.json({ revalidated: { paths, tags } }, { headers: NO_STORE });
}
