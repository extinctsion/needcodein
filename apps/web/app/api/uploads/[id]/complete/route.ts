import type { NextRequest } from "next/server";
import { withAuthErrors } from "@/lib/auth/roles";
import { requireOnboardedUser } from "@/lib/auth/server";
import { uploadDeps, uploadsUnavailable } from "@/lib/media/server";
import { completeUpload } from "@/lib/media/uploads";

const STATUS = { not_found: 404, not_uploaded: 409, invalid: 422 } as const;

/**
 * `POST /api/uploads/{id}/complete`, after the PUT to R2. Checks the stored file and confirms it.
 *
 * - 200 `{ id, url, width, height }`: ready to use (`url` is on R2_PUBLIC_URL).
 * - 404 not found (or not yours), 409 not uploaded yet, 422 not a valid image (it was deleted).
 *
 * Same-origin only (proxy.ts). See docs/media.md.
 */
export const POST = withAuthErrors(
  async (_request: NextRequest, ctx: RouteContext<"/api/uploads/[id]/complete">) => {
    const user = await requireOnboardedUser();
    const deps = uploadDeps();
    if (!deps) return uploadsUnavailable();

    const { id } = await ctx.params;
    const result = await completeUpload(deps, user.id, id);
    const headers = { "cache-control": "no-store" };
    if (!result.ok) {
      return Response.json(
        { error: result.problem, message: result.message },
        { status: STATUS[result.problem], headers },
      );
    }
    const { id: assetId, url, width, height } = result;
    return Response.json({ id: assetId, url, width, height }, { headers });
  },
);
