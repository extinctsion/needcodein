import { NextResponse, type NextRequest } from "next/server";
import { rejectCrossSiteRequest } from "@/lib/security/csrf";

/**
 * Runs before every `/api` route handler: refuses state-changing requests from other sites, so a
 * new handler is protected even if it forgets its own check. See docs/security.md.
 */
export function proxy(request: NextRequest) {
  return rejectCrossSiteRequest(request) ?? NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
