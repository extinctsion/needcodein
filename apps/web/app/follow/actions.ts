"use server";

import { updateTag } from "next/cache";
import { getDb } from "@needcode/db";
import { articleTags } from "@/lib/articles/public";
import { protectAction } from "@/lib/auth/roles";
import { requireOnboardedUser } from "@/lib/auth/server";
import { setFollow, type FollowTarget } from "@/lib/follows";
import { checkRateLimit, retryMessage } from "@/lib/security/rate-limit";

export type FollowState = { following: boolean; error?: string };

/** Follows or unfollows the person or tag in the form. Same-origin is enforced by Next. */
export async function saveFollow(previous: FollowState, form: FormData): Promise<FollowState> {
  const id = String(form.get("id") ?? "");
  const target: FollowTarget =
    form.get("kind") === "tag" ? { kind: "tag", slug: id } : { kind: "user", id };
  const on = form.get("on") === "true";

  const result = await protectAction(async () => {
    const user = await requireOnboardedUser();
    const limit = await checkRateLimit("follow", { userId: user.id });
    if (!limit.ok) return retryMessage(limit.retryAfterSeconds);
    if (!(await setFollow(getDb(), user.id, target, on))) return "You can't follow that.";
    // The profile's follower count is cached under the user's tag.
    if (target.kind === "user") updateTag(articleTags.user(target.id));
    return null;
  });

  if (!result.ok) {
    return {
      ...previous,
      error:
        result.error === "username_required"
          ? "Choose a username first."
          : "Your session has ended. Please sign in again.",
    };
  }
  return result.data ? { ...previous, error: result.data } : { following: on };
}
