import type { NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import { checkUsernameAvailability } from "@/lib/auth/onboarding";
import { withAuthErrors } from "@/lib/auth/roles";
import { requireUser } from "@/lib/auth/server";
import { rateLimitRequest } from "@/lib/security/rate-limit";

/**
 * `GET /api/username-availability?username=ada` → `{ available: true, username }` or
 * `{ available: false, problem, message }`. Used by the onboarding form while the user types.
 * Signed-in users only, and rate limited per user, so it can't be used to list usernames.
 */
export const GET = withAuthErrors(async (request: NextRequest) => {
  const user = await requireUser();
  const limited = await rateLimitRequest(request, "usernameCheck", { userId: user.id });
  if (limited) return limited;
  const username = request.nextUrl.searchParams.get("username") ?? "";
  const result = await checkUsernameAvailability(getDb(), username);
  return Response.json(result, { headers: { "cache-control": "no-store" } });
});
