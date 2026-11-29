import type { NextRequest } from "next/server";
import { suggest } from "@/lib/search/public";
import { parseSearchQuery } from "@/lib/search/query";

/**
 * `GET /api/search/suggest?q=fan` → `{ suggestions: ["Design Twitter", …] }`, for the search box
 * while typing. Public data only; answers are cached for a minute, here and in the browser.
 */
export async function GET(request: NextRequest) {
  const { q } = parseSearchQuery({ q: request.nextUrl.searchParams.get("q") ?? undefined });
  const suggestions = await suggest(q);
  return Response.json({ suggestions }, { headers: { "cache-control": "public, max-age=60" } });
}
