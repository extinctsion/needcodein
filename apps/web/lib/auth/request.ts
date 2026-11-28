import { siteUrl } from "@/lib/site";

/**
 * CSRF check for state-changing requests: the browser must say the request came from this site.
 * Accepts a matching `Origin` header (the request's own origin or `siteUrl()`), or, when a browser
 * sends no `Origin`, `Sec-Fetch-Site: same-origin`. Everything else is refused.
 */
export function isSameOriginRequest(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    return origin === new URL(request.url).origin || origin === siteUrl(env).origin;
  }
  return request.headers.get("sec-fetch-site") === "same-origin";
}

/** Client IP for the session list. Netlify sets `x-nf-client-connection-ip`. */
export function clientIp(headers: Headers): string | null {
  return (
    headers.get("x-nf-client-connection-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  );
}
