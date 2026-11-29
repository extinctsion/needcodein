import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import { redirectTable } from "@/lib/redirects/table";
import { rejectCrossSiteRequest } from "@/lib/security/csrf";

const findRedirect = redirectTable(() =>
  getDb().redirect.findMany({ select: { fromPath: true, toPath: true, statusCode: true } }),
);

/**
 * Runs before every `/api` route handler: refuses state-changing requests from other sites, so a
 * new handler is protected even if it forgets its own check. See docs/security.md.
 *
 * Runs before every page too: answers `Redirect` rows (renamed slugs) with a real 301, which a
 * streamed page can't. See docs/tracks.md.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/")) return rejectCrossSiteRequest(request) ?? NextResponse.next();

  if (request.method === "GET" || request.method === "HEAD") {
    const redirect = await findRedirect(pathname);
    if (redirect) {
      const to = new URL(redirect.to, request.url);
      if (to.origin === request.nextUrl.origin) to.search ||= request.nextUrl.search;
      return NextResponse.redirect(to, redirect.status);
    }
  }
  return NextResponse.next();
}

export const config = {
  // API routes, and pages: not Next's own files or anything with a file extension.
  matcher: ["/api/:path*", "/((?!api/|_next/|.*\\.[^/]+$).*)"],
};
