import type { NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import { getReactionState, isReactionKind, setReaction } from "@/lib/articles/reactions";
import { withAuthErrors } from "@/lib/auth/roles";
import { getCurrentUser, requireOnboardedUser } from "@/lib/auth/server";
import { rateLimitRequest } from "@/lib/security/rate-limit";

type Ctx = RouteContext<"/api/articles/[id]/reactions">;
const headers = { "cache-control": "no-store" };
const notFound = () =>
  Response.json(
    { error: "not_found", message: "This article isn't published." },
    { status: 404, headers },
  );

/**
 * `GET /api/articles/{id}/reactions` → `{ counts: { LIKE, INSIGHTFUL, SAVE }, mine: {...}, signedIn }`.
 * Anyone can read it; `mine` is all false when signed out. 404 unless the article is published.
 */
export async function GET(_request: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const state = await getReactionState(getDb(), id, user?.id ?? null);
  if (!state) return notFound();
  return Response.json({ ...state, signedIn: !!user }, { headers });
}

/**
 * `POST /api/articles/{id}/reactions` with `{ "kind": "LIKE" | "INSIGHTFUL" | "SAVE", "on": true }`
 * sets one reaction and answers with the fresh state (as GET).
 * 400 bad body, 401/403 signed out or no username, 404 not published, 429 rate limited.
 * Same-origin only (proxy.ts). See docs/article-page.md#reactions.
 */
export const POST = withAuthErrors(async (request: NextRequest, ctx: Ctx) => {
  const user = await requireOnboardedUser();
  const limited = await rateLimitRequest(request, "reaction", { userId: user.id });
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as { kind?: unknown; on?: unknown } | null;
  if (!isReactionKind(body?.kind) || typeof body.on !== "boolean") {
    return Response.json(
      {
        error: "invalid",
        message: "Send a kind (LIKE, INSIGHTFUL or SAVE) and on (true or false).",
      },
      { status: 400, headers },
    );
  }

  const { id } = await ctx.params;
  const state = await setReaction(getDb(), user.id, id, body.kind, body.on);
  if (!state) return notFound();
  return Response.json({ ...state, signedIn: true }, { headers });
});
