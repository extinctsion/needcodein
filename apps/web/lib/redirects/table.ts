// `Redirect` rows (renamed track and topic slugs, old URLs), answered by proxy.ts with a real
// 301 before any page renders. See docs/tracks.md.

export type RedirectRow = { fromPath: string; toPath: string; statusCode: number };

const STATUSES = new Set([301, 302, 307, 308]);
export const REDIRECT_TTL_MS = 60_000;

/**
 * Returns a lookup over the whole table, loaded once and reloaded after `ttlMs`. A failed load
 * counts as an empty table until the next reload, so a database outage never blocks pages.
 */
// shortcut: holds every row in memory per server instance; switch to a lookup by path if the table grows past a few thousand rows.
export function redirectTable(
  load: () => Promise<RedirectRow[]>,
  ttlMs = REDIRECT_TTL_MS,
  now: () => number = Date.now,
) {
  let cached: { at: number; rules: Promise<Map<string, RedirectRow>> } | null = null;
  return async (path: string): Promise<{ to: string; status: number } | null> => {
    if (!cached || now() - cached.at >= ttlMs) {
      const rules = load()
        .then((rows) => new Map(rows.map((row) => [row.fromPath, row])))
        .catch((error: Error) => {
          console.warn("Redirects unavailable: couldn't load the Redirect table.", error.message);
          return new Map<string, RedirectRow>();
        });
      cached = { at: now(), rules };
    }
    const row = (await cached.rules).get(path);
    if (!row) return null;
    return { to: row.toPath, status: STATUSES.has(row.statusCode) ? row.statusCode : 301 };
  };
}
