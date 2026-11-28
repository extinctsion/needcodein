import { isSameOriginRequest } from "@/lib/auth/request";

/** Methods that never change anything. Every other method must come from this site. */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * API routes called by other servers, not browsers. They authenticate with a shared secret
 * instead of cookies, so cross-site request forgery doesn't apply to them.
 * Keep this list short and document each entry in docs/security.md.
 */
export const CROSS_ORIGIN_API_ROUTES: readonly string[] = [
  "/api/revalidate", // admin.needcode.in, with REVALIDATE_SECRET
];

function isCrossOriginRoute(pathname: string): boolean {
  return CROSS_ORIGIN_API_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

/**
 * The CSRF origin check for route handlers under `/api`, run by `proxy.ts` before any handler.
 * Returns a 403 response for a state-changing request from another site, or `null` to continue.
 * Server actions are not covered here: Next.js already refuses them when `Origin` doesn't match
 * the host.
 */
export function rejectCrossSiteRequest(request: Request): Response | null {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return null;
  if (isCrossOriginRoute(new URL(request.url).pathname)) return null;
  if (isSameOriginRequest(request)) return null;
  return Response.json(
    { error: "cross_site", message: "Cross-site request refused." },
    { status: 403, headers: { "cache-control": "no-store" } },
  );
}
