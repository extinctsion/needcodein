import type { Metadata } from "next";
import NextLink from "@/components/ui/next-link";
import { Suspense } from "react";
import { getDb } from "@needcode/db";
import { Button, Card, SkeletonCardList } from "@/components/ui";
import { cn } from "@/lib/cn";
import { requireOnboardedUserOrRedirect } from "@/lib/auth/server";
import {
  listNotifications,
  NOTIFICATIONS_LIMIT,
  type NotificationView,
} from "@/lib/notifications/notifications";
import { routes } from "@/lib/routes";
import { markRead } from "./actions";

export const metadata: Metadata = {
  title: "Notifications",
  robots: { index: false },
};

/** Notifications: review results, badges, replies, comments and follows (PRD §5.7). */
export default function NotificationsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <Suspense
        fallback={
          <>
            <h1 className="m-0 text-[32px] leading-tight sm:text-[40px]">Notifications</h1>
            <SkeletonCardList label="Loading your notifications…" />
          </>
        }
      >
        <NotificationList />
      </Suspense>
    </main>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

async function NotificationList() {
  const user = await requireOnboardedUserOrRedirect(routes.notifications);
  const notifications = await listNotifications(getDb(), user);
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="m-0 text-[32px] leading-tight sm:text-[40px]">Notifications</h1>
        {unread > 0 ? (
          <form action={markRead}>
            <Button type="submit" variant="secondary">
              Mark all as read
            </Button>
          </form>
        ) : null}
      </div>

      {notifications.length === 0 ? (
        <Card className="flex flex-col gap-2">
          <h2 className="m-0 text-2xl">Nothing yet</h2>
          <p className="m-0 text-muted">
            Review results, badges and replies to your comments will show up here.
          </p>
        </Card>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {notifications.map((notification) => (
            <li key={notification.id}>
              <NotificationRow notification={notification} />
            </li>
          ))}
        </ul>
      )}
      {notifications.length === NOTIFICATIONS_LIMIT ? (
        <p className="m-0 text-sm text-muted">
          Showing your {NOTIFICATIONS_LIMIT} most recent notifications.
        </p>
      ) : null}
    </>
  );
}

function NotificationRow({ notification }: { notification: NotificationView }) {
  const { text, href, read } = notification;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-card border px-6 py-5 text-text",
        read ? "border-border bg-surface" : "border-accent bg-accent-soft",
      )}
    >
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
        <p className="m-0">
          {read ? null : <span className="sr-only">Unread: </span>}
          {href ? (
            <NextLink
              href={href}
              className="text-text underline decoration-border underline-offset-4 hover:text-accent-text hover:decoration-current"
            >
              {text}
            </NextLink>
          ) : (
            text
          )}
        </p>
        <p className="m-0 text-sm text-muted">{formatDate(notification.createdAt)}</p>
      </div>
      {read ? null : (
        <form action={markRead}>
          <input type="hidden" name="id" value={notification.id} />
          <Button type="submit" variant="ghost" aria-label={`Mark as read: ${text}`}>
            Mark as read
          </Button>
        </form>
      )}
    </div>
  );
}
