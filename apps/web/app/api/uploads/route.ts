import { after, type NextRequest } from "next/server";
import { withAuthErrors } from "@/lib/auth/roles";
import { requireOnboardedUser } from "@/lib/auth/server";
import { uploadDeps, uploadsUnavailable } from "@/lib/media/server";
import { cleanupStaleUploads, createUpload } from "@/lib/media/uploads";
import { rateLimitRequest } from "@/lib/security/rate-limit";

/** Share of requests that also clean up abandoned uploads, after responding. */
const CLEANUP_PROBABILITY = 0.05;

/**
 * `POST /api/uploads` with `{ "type": "image/png", "bytes": 123456 }` reserves an image upload.
 *
 * - 201 `{ id, upload: { url, method: "PUT", headers, expiresAt } }`: PUT the file to `url` with
 *   exactly `headers`, then call `POST /api/uploads/{id}/complete`.
 * - 400 `{ error: "type" | "size" | "empty", message }`: not a PNG/JPEG/WebP/GIF, or over 5 MB.
 * - 401/403 signed out or no username, 429 rate limited, 503 uploads not configured.
 *
 * Same-origin only (proxy.ts). See docs/media.md.
 */
export const POST = withAuthErrors(async (request: NextRequest) => {
  const user = await requireOnboardedUser();
  const deps = uploadDeps();
  if (!deps) return uploadsUnavailable();

  const limited = await rateLimitRequest(request, "upload", { userId: user.id });
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as {
    type?: unknown;
    bytes?: unknown;
  } | null;
  const result = await createUpload(deps, user.id, { type: body?.type, bytes: body?.bytes });
  if (!result.ok) {
    return Response.json(
      { error: result.problem, message: result.message },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  if (Math.random() < CLEANUP_PROBABILITY) {
    after(() =>
      cleanupStaleUploads(deps).catch((error) => console.error("Upload cleanup failed:", error)),
    );
  }
  return Response.json(
    { id: result.id, upload: result.upload },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
});
