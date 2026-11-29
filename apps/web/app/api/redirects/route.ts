import { connection } from "next/server";
import { getDb } from "@needcode/db";

/**
 * `GET /api/redirects` → every `Redirect` row, for proxy.ts. The proxy runs as an edge function
 * on Netlify, which can't load the Postgres driver, so it reads the table through this route.
 * Public on purpose: every row is already visible as a redirect. See docs/tracks.md.
 */
export async function GET() {
  await connection(); // read at request time, never at build
  const rows = await getDb().redirect.findMany({
    select: { fromPath: true, toPath: true, statusCode: true },
  });
  return Response.json(rows, { headers: { "cache-control": "public, max-age=0, s-maxage=60" } });
}
