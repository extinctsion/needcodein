"use server";

import { getDb } from "@needcode/db";
import { protectAction } from "@/lib/auth/roles";
import { requireUser } from "@/lib/auth/server";
import { checkRateLimit, retryMessage } from "@/lib/security/rate-limit";
import { setTopicComplete } from "@/lib/tracks/progress";

export type ProgressState = { done: boolean; error?: string };

/** Marks the form's topic complete or not. Same-origin is enforced by Next. */
export async function saveProgress(
  previous: ProgressState,
  form: FormData,
): Promise<ProgressState> {
  const topicId = String(form.get("topicId") ?? "");
  const done = form.get("done") === "true";

  const result = await protectAction(async () => {
    const user = await requireUser();
    const limit = await checkRateLimit("progress", { userId: user.id });
    if (!limit.ok) return retryMessage(limit.retryAfterSeconds);
    if (!(await setTopicComplete(getDb(), user.id, topicId, done)))
      return "That topic no longer exists.";
    return null;
  });

  if (!result.ok) return { ...previous, error: "Your session has ended. Please sign in again." };
  return result.data ? { ...previous, error: result.data } : { done };
}
