import type { NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import { commentProblemResponse, getCommentThread, setCommentLike } from "@/lib/articles/comments";
import { withAuthErrors } from "@/lib/auth/roles";
import { requireOnboardedUser } from "@/lib/auth/server";
import { rateLimitRequest } from "@/lib/security/rate-limit";

type Ctx = RouteContext<"/api/comments/[id]/like">;

/**
 * `POST /api/comments/{id}/like` with `{ "on": true | false }` sets your like and answers with the
 * article's fresh thread. Rate limited by the `reaction` policy. See docs/article-page.md#comments.
 */
export const POST = withAuthErrors(async (request: NextRequest, ctx: Ctx) => {
  const user = await requireOnboardedUser();
  const limited = await rateLimitRequest(request, "reaction", { userId: user.id });
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as { on?: unknown } | null;
  if (typeof body?.on !== "boolean") {
    return Response.json(
      { error: "invalid", message: "Send on (true or false)." },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  const { id } = await ctx.params;
  const db = getDb();
  const result = await setCommentLike(db, user.id, id, body.on);
  if ("problem" in result) return commentProblemResponse(result.problem);
  const thread = await getCommentThread(db, result.articleId, user.id);
  return Response.json({ ...thread, signedIn: true }, { headers: { "cache-control": "no-store" } });
});
