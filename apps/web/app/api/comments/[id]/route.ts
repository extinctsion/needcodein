import type { NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import {
  commentProblemResponse,
  deleteComment,
  editComment,
  getCommentThread,
} from "@/lib/articles/comments";
import { withAuthErrors } from "@/lib/auth/roles";
import { requireOnboardedUser } from "@/lib/auth/server";
import { rateLimitRequest } from "@/lib/security/rate-limit";

type Ctx = RouteContext<"/api/comments/[id]">;
const headers = { "cache-control": "no-store" };

async function thread(articleId: string, userId: string) {
  const fresh = await getCommentThread(getDb(), articleId, userId);
  return Response.json({ ...fresh, signedIn: true }, { headers });
}

/**
 * `PATCH /api/comments/{id}` with `{ "body": "..." }` edits your own comment and answers with the
 * article's fresh thread. Rate limited by the `comment` policy. See docs/article-page.md#comments.
 */
export const PATCH = withAuthErrors(async (request: NextRequest, ctx: Ctx) => {
  const user = await requireOnboardedUser();
  const limited = await rateLimitRequest(request, "comment", { userId: user.id });
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as { body?: unknown } | null;
  if (typeof body?.body !== "string") return commentProblemResponse("empty");

  const { id } = await ctx.params;
  const result = await editComment(getDb(), user.id, id, body.body);
  if ("problem" in result) return commentProblemResponse(result.problem);
  return thread(result.articleId, user.id);
});

/** `DELETE /api/comments/{id}` deletes your own comment and answers with the fresh thread. */
export const DELETE = withAuthErrors(async (_request: NextRequest, ctx: Ctx) => {
  const user = await requireOnboardedUser();
  const { id } = await ctx.params;
  const result = await deleteComment(getDb(), user.id, id);
  if ("problem" in result) return commentProblemResponse(result.problem);
  return thread(result.articleId, user.id);
});
