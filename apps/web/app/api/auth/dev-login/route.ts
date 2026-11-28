import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import { safeNextPath } from "@/lib/auth/cookies";
import { isDevLoginEnabled } from "@/lib/auth/dev-login";
import { isSameOriginRequest } from "@/lib/auth/request";
import { redirectWithNewSession } from "@/lib/auth/start-session";
import { routes } from "@/lib/routes";
import { rateLimitRequest } from "@/lib/security/rate-limit";

/**
 * Local development only: sign in as a seeded user by username, without Google.
 * Returns 404 unless `next dev` runs with DEV_LOGIN_ENABLED=true (see lib/auth/dev-login.ts).
 */
export async function POST(request: NextRequest) {
  // Written out literally so `next build` inlines NODE_ENV and drops the rest of this handler
  // from production bundles. `isDevLoginEnabled` repeats the check and adds the opt-in flag.
  if (process.env.NODE_ENV !== "development" || !isDevLoginEnabled()) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (!isSameOriginRequest(request)) {
    return new NextResponse("Cross-site request refused", { status: 403 });
  }
  const limited = await rateLimitRequest(request, "auth", { format: "html" });
  if (limited) return limited;

  const form = await request.formData().catch(() => null);
  const username = String(form?.get("username") ?? "")
    .trim()
    .toLowerCase();
  const next = safeNextPath(String(form?.get("next") ?? "/"));

  const db = getDb();
  const user = username
    ? await db.user.findUnique({
        where: { username },
        select: { id: true, bannedAt: true, deletedAt: true },
      })
    : null;
  if (!user || user.bannedAt || user.deletedAt) {
    return NextResponse.redirect(new URL(`${routes.signIn}?error=dev_login`, request.url), 303);
  }

  return redirectWithNewSession(db, request, user.id, next);
}
