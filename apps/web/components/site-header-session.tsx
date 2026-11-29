import { unstable_rethrow } from "next/navigation";
import { getDb } from "@needcode/db";
import { getCurrentUser } from "@/lib/auth/server";
import { unreadNotificationCount } from "@/lib/notifications/notifications";
import { SiteHeader } from "./site-header";

/**
 * The header for the current visitor. Reads the session cookie, so the root layout renders it
 * inside `<Suspense>`: the rest of the page stays in the static shell.
 * If the session can't be read (database down), the header shows "Sign in" rather than
 * taking every page down with it.
 */
export async function SiteHeaderForSession() {
  let user = null;
  let unread = 0;
  try {
    user = await getCurrentUser();
    if (user) unread = await unreadNotificationCount(getDb(), user.id);
  } catch (error) {
    // Let Next.js's own signals (prerender bail-out, redirects) through.
    unstable_rethrow(error);
    console.error("Could not read the session for the header:", error);
  }
  return <SiteHeader user={user} unreadNotifications={unread} />;
}
