import type { NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import { commentProblemResponse, createComment, getCommentThread } from "@/lib/articles/comments";
import { withAuthErrors } from "@/lib/auth/roles";
import { getCurrentUser, requireOnboardedUser } from "@/lib/auth/server";
import { rateLimitRequest } from "@/lib/security/rate-limit";

type Ctx = RouteContext<"/api/articles/[id]/comments">;
const headers = { "cache-control": "no-store" };

/**
 * `GET /api/articles/{id}/comments` → `{ comments, count, signedIn }`. Anyone can read it.
 * 404 unless the article is published. See docs/article-page.md#comments.
 */
export async function GET(_request: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const thread = await getCommentThread(getDb(), id, user?.id ?? null);
  if (!thread) return commentProblemResponse("not_found");
  return Response.json({ ...thread, signedIn: !!user }, { headers });
}

/**
 * `POST /api/articles/{id}/comments` with `{ "body": "...", "parentId"?: "..." }` posts a comment
 * or a reply and answers 201 with the fresh thread (as GET). Needs a username; same-origin only
 * (proxy.ts); rate limited by the `comment` policy.
 */
export const POST = withAuthErrors(async (request: NextRequest, ctx: Ctx) => {
  const user = await requireOnboardedUser();
  const limited = await rateLimitRequest(request, "comment", { userId: user.id });
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as {
    body?: unknown;
    parentId?: unknown;
  } | null;
  if (
    typeof body?.body !== "string" ||
    (body.parentId != null && typeof body.parentId !== "string")
  ) {
    return commentProblemResponse("empty");
  }

  const { id } = await ctx.params;
  const db = getDb();
  const problem = await createComment(db, user.id, id, {
    body: body.body,
    parentId: body.parentId,
  });
  if (problem) return commentProblemResponse(problem);
  const thread = await getCommentThread(db, id, user.id);
  return Response.json({ ...thread, signedIn: true }, { status: 201, headers });
});
