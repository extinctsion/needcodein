import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import { withAuthErrors } from "@/lib/auth/roles";
import { requireOnboardedUser } from "@/lib/auth/server";
import { isFollowKind, setFollow } from "@/lib/follows";
import { profileTags } from "@/lib/profile/public";
import { rateLimitRequest } from "@/lib/security/rate-limit";

const headers = { "cache-control": "no-store" };

/**
 * `POST /api/follows` with `{ "kind": "user" | "tag", "target": "<username or tag slug>", "on": true }`
 * follows or unfollows and answers `{ following }`.
 * 400 bad body or following yourself, 401/403 signed out or no username, 404 unknown target,
 * 429 rate limited. Same-origin only (proxy.ts). See docs/follows.md.
 */
export const POST = withAuthErrors(async (request: NextRequest) => {
  const user = await requireOnboardedUser();
  const limited = await rateLimitRequest(request, "follow", { userId: user.id });
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as {
    kind?: unknown;
    target?: unknown;
    on?: unknown;
  } | null;
  if (
    !isFollowKind(body?.kind) ||
    typeof body.target !== "string" ||
    body.target.length === 0 ||
    body.target.length > 100 ||
    typeof body.on !== "boolean"
  ) {
    return Response.json(
      { error: "invalid", message: "Send kind (user or tag), target and on (true or false)." },
      { status: 400, headers },
    );
  }

  const result = await setFollow(getDb(), user.id, body.kind, body.target, body.on);
  if (!result.ok) {
    return result.problem === "self"
      ? Response.json(
          { error: "invalid", message: "You can't follow yourself." },
          { status: 400, headers },
        )
      : Response.json(
          { error: "not_found", message: "Nothing to follow there." },
          { status: 404, headers },
        );
  }
  // The profile's follower count. Only the profile's own cache entry, not the user's articles.
  if (body.kind === "user") revalidateTag(profileTags.path(body.target), { expire: 0 });
  return Response.json({ following: result.following }, { headers });
});
