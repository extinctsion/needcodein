import { unstable_rethrow } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/server";
import { SiteHeader } from "./site-header";

/**
 * The header for the current visitor. Reads the session cookie, so the root layout renders it
 * inside `<Suspense>`: the rest of the page stays in the static shell.
 * If the session can't be read (database down), the header shows "Sign in" rather than
 * taking every page down with it.
 */
export async function SiteHeaderForSession() {
  let user = null;
  try {
    user = (await getCurrentSession())?.user ?? null;
  } catch (error) {
    // Let Next.js's own signals (prerender bail-out, redirects) through.
    unstable_rethrow(error);
    console.error("Could not read the session for the header:", error);
  }
  return <SiteHeader user={user} />;
}
