"use client";

import NextLink from "@/components/ui/next-link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BookmarkIcon, BulbIcon, HeartIcon, ShareIcon } from "@/components/icons";
import { ReportButton } from "@/components/report-button";
import type { ReactionKind, ReactionState } from "@/lib/articles/reactions";
import { cn } from "@/lib/cn";
import { onboardingPath, routes } from "@/lib/routes";

// Like, Insightful, Save and Share under the article title. The article page is cached for
// everyone, so this loads the live counts in the browser. Clicks update at once (optimistic) and
// are sent one at a time per button until the server agrees with the last click, so rapid
// toggling always ends on the state the reader sees. See docs/article-page.md#reactions.

type Loaded = ReactionState & { signedIn: boolean };
type Notice = { text: string; link?: { href: string; label: string } } | null;

const BUTTONS: { kind: ReactionKind; label: string; icon: (on: boolean) => ReactNode }[] = [
  {
    kind: "LIKE",
    label: "Like",
    icon: (on) => <HeartIcon size={18} fill={on ? "currentColor" : "none"} />,
  },
  { kind: "INSIGHTFUL", label: "Insightful", icon: () => <BulbIcon size={18} /> },
  {
    kind: "SAVE",
    label: "Save",
    icon: (on) => <BookmarkIcon size={18} fill={on ? "currentColor" : "none"} />,
  },
];

const pill =
  "inline-flex h-11 items-center gap-2 rounded-control border px-3.5 text-sm cursor-pointer " +
  "transition-colors aria-disabled:cursor-default aria-disabled:opacity-60";

export function ReactionBar({
  articleId,
  href,
  title,
}: {
  articleId: string;
  href: string;
  title: string;
}) {
  const [server, setServer] = useState<Loaded | null>(null);
  const [desired, setDesired] = useState<Record<ReactionKind, boolean> | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  // Refs mirror the state so the send loop reads the latest click, not the one it started with.
  const serverRef = useRef<Loaded | null>(null);
  const desiredRef = useRef<Record<ReactionKind, boolean> | null>(null);
  const sending = useRef<Set<ReactionKind>>(new Set());
  const endpoint = `/api/articles/${encodeURIComponent(articleId)}/reactions`;

  const applyServer = useCallback((next: Loaded) => {
    serverRef.current = next;
    setServer(next);
  }, []);
  const applyDesired = useCallback((next: Record<ReactionKind, boolean>) => {
    desiredRef.current = next;
    setDesired(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(endpoint, { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<Loaded>) : null))
      .then((loaded) => {
        if (cancelled || !loaded) return;
        applyServer(loaded);
        applyDesired(loaded.mine);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [endpoint, applyServer, applyDesired]);

  const sync = useCallback(
    async (kind: ReactionKind) => {
      if (sending.current.has(kind)) return;
      sending.current.add(kind);
      try {
        while (desiredRef.current && serverRef.current) {
          const on = desiredRef.current[kind];
          if (on === serverRef.current.mine[kind]) break;
          const response = await fetch(endpoint, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ kind, on }),
          }).catch(() => null);
          const body = response ? await response.json().catch(() => null) : null;
          if (response?.ok && body) {
            applyServer(body as Loaded);
            continue;
          }
          // Failed: show why and put this button back to what the server has.
          applyDesired({ ...desiredRef.current, [kind]: serverRef.current.mine[kind] });
          if (body?.error === "unauthenticated") {
            setNotice({
              text: "Your session has ended.",
              link: { href: signInHref(href), label: "Sign in again" },
            });
          } else if (body?.error === "username_required") {
            setNotice({
              text: "Choose a username to react.",
              link: { href: onboardingPath(href), label: "Choose a username" },
            });
          } else {
            setNotice({
              text: body?.message ?? "Couldn't save that. Check your connection and try again.",
            });
          }
          break;
        }
      } finally {
        sending.current.delete(kind);
      }
    },
    [endpoint, href, applyServer, applyDesired],
  );

  function toggle(kind: ReactionKind) {
    if (!server || !desired) return;
    if (!server.signedIn) {
      setNotice({
        text: "Sign in to like, mark insightful or save articles.",
        link: { href: signInHref(href), label: "Sign in" },
      });
      return;
    }
    setNotice(null);
    applyDesired({ ...desired, [kind]: !desired[kind] });
    void sync(kind);
  }

  async function share() {
    const url = new URL(href, window.location.origin).toString();
    if (navigator.share) {
      // Cancelling the share sheet rejects; that's not an error worth showing.
      await navigator.share({ title, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice({ text: "Link copied." });
    } catch {
      setNotice({ text: `Copy this link: ${url}` });
    }
  }

  return (
    <div className="-mt-3 border-b border-border pb-3">
      <div role="group" aria-label="Reactions" className="flex flex-wrap gap-2">
        {BUTTONS.map(({ kind, label, icon }) => {
          const on = desired?.[kind] ?? false;
          // The confirmed count, shifted by any click the server hasn't confirmed yet.
          const count = server
            ? server.counts[kind] + Number(on) - Number(server.mine[kind])
            : null;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={on}
              aria-disabled={!server}
              onClick={() => toggle(kind)}
              className={cn(
                pill,
                on
                  ? "border-accent-text bg-accent-soft font-semibold text-accent-text"
                  : "border-border bg-transparent text-text hover:bg-sunk",
              )}
            >
              {icon(on)}
              {label}
              {count !== null ? <span className="tabular-nums">{count}</span> : null}
            </button>
          );
        })}
        <button
          type="button"
          aria-label="Share"
          onClick={share}
          className={cn(
            pill,
            "ml-auto w-11 justify-center border-border px-0 text-text hover:bg-sunk",
          )}
        >
          <ShareIcon size={18} />
        </button>
        {server ? (
          <ReportButton
            targetType="ARTICLE"
            targetId={articleId}
            signedIn={server.signedIn}
            signInHref={signInHref(href)}
            returnTo={href}
            className="inline-flex h-11 items-center rounded-control border-0 bg-transparent px-2.5 text-sm text-muted no-underline cursor-pointer hover:bg-sunk hover:text-text"
          />
        ) : null}
      </div>
      <p role="status" className="m-0 text-sm text-muted [&:not(:empty)]:mt-2">
        {notice ? (
          <>
            {notice.text}
            {notice.link ? (
              <>
                {" "}
                <NextLink
                  href={notice.link.href}
                  className="font-semibold text-accent-text underline underline-offset-4"
                >
                  {notice.link.label}
                </NextLink>
              </>
            ) : null}
          </>
        ) : null}
      </p>
    </div>
  );
}

function signInHref(next: string): string {
  return `${routes.signIn}?next=${encodeURIComponent(next)}`;
}
