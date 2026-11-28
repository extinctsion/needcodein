"use server";

import { redirect } from "next/navigation";
import { getDb } from "@needcode/db";
import { safeNextPath } from "@/lib/auth/cookies";
import { claimUsername } from "@/lib/auth/onboarding";
import { protectAction } from "@/lib/auth/roles";
import { requireUser } from "@/lib/auth/server";
import { checkRateLimit, retryMessage } from "@/lib/security/rate-limit";

export type ChooseUsernameState = { error?: string; value?: string };

/** Saves the chosen username, then continues to `next`. Returns an error for the form otherwise. */
export async function chooseUsername(
  _previous: ChooseUsernameState,
  form: FormData,
): Promise<ChooseUsernameState> {
  const value = String(form.get("username") ?? "");
  const next = safeNextPath(String(form.get("next") ?? "/"));

  const result = await protectAction(async () => {
    const user = await requireUser();
    // Already onboarded (another tab, or a double submit): nothing to do.
    if (user.username) return { ok: true as const, username: user.username };
    const limit = await checkRateLimit("usernameClaim", { userId: user.id });
    if (!limit.ok) {
      return {
        ok: false as const,
        problem: "rate_limited" as const,
        message: retryMessage(limit.retryAfterSeconds),
      };
    }
    return claimUsername(getDb(), user.id, value);
  });

  if (!result.ok) return { error: "Your session has ended. Please sign in again.", value };
  if (!result.data.ok) {
    if (result.data.problem !== "already_set") return { error: result.data.message, value };
  }
  redirect(next);
}
