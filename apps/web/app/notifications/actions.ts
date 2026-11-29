"use server";

import { refresh } from "next/cache";
import { getDb } from "@needcode/db";
import { protectAction } from "@/lib/auth/roles";
import { requireUser } from "@/lib/auth/server";
import { markNotificationsRead } from "@/lib/notifications/notifications";

/** Marks one notification read (form field `id`), or all of them when `id` is absent. */
export async function markRead(form: FormData): Promise<void> {
  const id = form.get("id");
  await protectAction(async () => {
    const user = await requireUser();
    await markNotificationsRead(getDb(), user.id, typeof id === "string" && id ? id : undefined);
  });
  // Re-renders the page and the header's unread count.
  refresh();
}
