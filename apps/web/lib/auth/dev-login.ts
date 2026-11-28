/**
 * The dev login signs in as any seeded user without Google. It only works when BOTH:
 * - `NODE_ENV` is `development` (`next dev`). `next build` sets `production`, so it is off in
 *   every deployed build, previews included, whatever the other variable says.
 * - `DEV_LOGIN_ENABLED=true` is set explicitly.
 */
export function isDevLoginEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV === "development" && env.DEV_LOGIN_ENABLED === "true";
}
