"use client";

import NextLink from "@/components/ui/next-link";
import { useEffect, useState, type FormEvent } from "react";
import { MarkdownBody } from "@/components/markdown";
import { ReportButton } from "@/components/report-button";
import { Avatar, Button, Loading, Skeleton, SkeletonText, Textarea } from "@/components/ui";
import type { CommentThread, CommentView } from "@/lib/articles/comments";
import { COMMENT_MAX_LENGTH } from "@/lib/articles/comment-limits";
import { cn } from "@/lib/cn";
import { onboardingPath, routes } from "@/lib/routes";

// The comment thread under an article. The page is cached for everyone, so the thread loads in
// the browser, and every change answers with the fresh thread. See docs/article-page.md#comments.

type Loaded = CommentThread & { signedIn: boolean };
type Notice = { text: string; link?: { href: string; label: string } } | null;
type Send = (url: string, method: string, body?: unknown) => Promise<boolean>;

const action =
  "inline-flex h-11 items-center rounded-control px-2.5 text-[13px] text-muted cursor-pointer " +
  "bg-transparent border-0 hover:bg-sunk hover:text-text";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function Comments({ articleId, href }: { articleId: string; href: string }) {
  const [thread, setThread] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const endpoint = `/api/articles/${encodeURIComponent(articleId)}/comments`;
  const signIn = `${routes.signIn}?next=${encodeURIComponent(`${href}#comments`)}`;

  useEffect(() => {
    let cancelled = false;
    fetch(endpoint, { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<Loaded>) : null))
      .then((loaded) => {
        if (cancelled) return;
        if (loaded) setThread(loaded);
        else setFailed(true);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [endpoint]);

  const send: Send = async (url, method, body) => {
    setNotice(null);
    const response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch(() => null);
    const json = response ? await response.json().catch(() => null) : null;
    if (response?.ok && json) {
      setThread(json as Loaded);
      return true;
    }
    if (json?.error === "unauthenticated") {
      setNotice({
        text: "Your session has ended.",
        link: { href: signIn, label: "Sign in again" },
      });
    } else if (json?.error === "username_required") {
      setNotice({
        text: "Choose a username to comment.",
        link: { href: onboardingPath(href), label: "Choose a username" },
      });
    } else {
      setNotice({
        text: json?.message ?? "Couldn't save that. Check your connection and try again.",
      });
    }
    return false;
  };

  return (
    <section
      id="comments"
      aria-labelledby="comments-heading"
      className="flex scroll-mt-20 flex-col gap-5 rounded-card-lg border border-border bg-surface p-5 sm:p-9"
    >
      <h2 id="comments-heading" className="m-0 text-2xl font-semibold">
        Comments{thread ? ` (${thread.count})` : ""}
      </h2>

      {thread?.signedIn ? (
        <CommentForm
          label="Add to the discussion"
          placeholder="Ask a question or share how you’d approach it…"
          submitLabel="Post comment"
          onSubmit={(body) => send(endpoint, "POST", { body })}
        />
      ) : thread ? (
        <p className="m-0 text-[15px] text-muted">
          <NextLink
            href={signIn}
            className="font-semibold text-accent-text underline underline-offset-4"
          >
            Sign in
          </NextLink>{" "}
          to join the discussion.
        </p>
      ) : null}

      <p role="status" className="m-0 text-sm text-muted empty:hidden">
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

      {failed ? (
        <p className="m-0 text-[15px] text-muted">
          Comments couldn&apos;t be loaded. Refresh to try again.
        </p>
      ) : !thread ? (
        <Loading label="Loading comments…" className="flex flex-col gap-5">
          {[0, 1].map((i) => (
            <div key={i} className="flex gap-3">
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-3.5 w-32 rounded-md" />
                <SkeletonText lines={2} />
              </div>
            </div>
          ))}
        </Loading>
      ) : thread.comments.length === 0 ? (
        <p className="m-0 text-[15px] text-muted">No comments yet. Start the discussion.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {thread.comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              articleEndpoint={endpoint}
              signedIn={thread.signedIn}
              signIn={signIn}
              href={href}
              send={send}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

function CommentItem({
  comment,
  articleEndpoint,
  signedIn,
  signIn,
  href,
  send,
  isReply = false,
}: {
  comment: CommentView;
  articleEndpoint: string;
  signedIn: boolean;
  signIn: string;
  href: string;
  send: Send;
  isReply?: boolean;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "reply">("view");
  const [liking, setLiking] = useState(false);
  const url = `/api/comments/${encodeURIComponent(comment.id)}`;
  const { author } = comment;

  async function like() {
    if (liking) return;
    setLiking(true);
    await send(`${url}/like`, "POST", { on: !comment.liked });
    setLiking(false);
  }

  async function remove() {
    if (window.confirm("Delete this comment? Replies to it stay up.")) await send(url, "DELETE");
  }

  return (
    <li className="flex flex-col gap-3">
      <div className="flex gap-3">
        {author ? (
          <Avatar name={author.name} src={author.avatarUrl} />
        ) : (
          <span aria-hidden="true" className="size-9 flex-none rounded-full bg-sunk" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {comment.state === "visible" && mode === "edit" ? (
            <CommentForm
              label="Edit your comment"
              initial={comment.body ?? ""}
              submitLabel="Save changes"
              onCancel={() => setMode("view")}
              onSubmit={async (body) => {
                const ok = await send(url, "PATCH", { body });
                if (ok) setMode("view");
                return ok;
              }}
            />
          ) : (
            <div className="rounded-control border border-border px-3.5 py-3">
              <div className="mb-1 text-sm">
                {author?.username ? (
                  <NextLink
                    href={routes.profile(author.username)}
                    className="font-semibold text-text no-underline hover:underline"
                  >
                    {author.name}
                  </NextLink>
                ) : author ? (
                  <strong>{author.name}</strong>
                ) : null}
                <span className="text-muted">
                  {author ? " · " : ""}
                  <time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time>
                  {comment.editedAt ? " · edited" : ""}
                </span>
              </div>
              {comment.html !== null ? (
                <MarkdownBody html={comment.html} className="comment-body" />
              ) : (
                <p className="m-0 text-[15px] text-muted italic">
                  {comment.state === "hidden"
                    ? "This comment was hidden by a moderator."
                    : "This comment was deleted."}
                </p>
              )}
            </div>
          )}

          {comment.state === "visible" && mode !== "edit" ? (
            <div className="flex flex-wrap gap-1">
              {signedIn ? (
                <button
                  type="button"
                  aria-pressed={comment.liked}
                  aria-disabled={liking}
                  onClick={like}
                  className={cn(action, comment.liked && "font-semibold text-accent-text")}
                >
                  Like · {comment.likes}
                </button>
              ) : (
                <NextLink href={signIn} className={cn(action, "no-underline")}>
                  Like · {comment.likes}
                </NextLink>
              )}
              {!isReply && signedIn ? (
                <button
                  type="button"
                  aria-expanded={mode === "reply"}
                  onClick={() => setMode(mode === "reply" ? "view" : "reply")}
                  className={action}
                >
                  Reply
                </button>
              ) : null}
              {comment.mine ? (
                <>
                  <button type="button" onClick={() => setMode("edit")} className={action}>
                    Edit
                  </button>
                  <button type="button" onClick={remove} className={action}>
                    Delete
                  </button>
                </>
              ) : (
                <ReportButton
                  targetType="COMMENT"
                  targetId={comment.id}
                  signedIn={signedIn}
                  signInHref={signIn}
                  returnTo={href}
                  className={cn(action, "no-underline")}
                />
              )}
            </div>
          ) : null}

          {mode === "reply" ? (
            <CommentForm
              label={`Reply to ${author?.name ?? "this comment"}`}
              submitLabel="Post reply"
              onCancel={() => setMode("view")}
              onSubmit={async (body) => {
                const ok = await send(articleEndpoint, "POST", { body, parentId: comment.id });
                if (ok) setMode("view");
                return ok;
              }}
            />
          ) : null}
        </div>
      </div>

      {comment.replies.length > 0 ? (
        <ol className="m-0 flex list-none flex-col gap-4 p-0 pl-6 sm:pl-12">
          {comment.replies.map((reply) => (
            <CommentItem
              key={reply.id}
              comment={reply}
              articleEndpoint={articleEndpoint}
              signedIn={signedIn}
              signIn={signIn}
              href={href}
              send={send}
              isReply
            />
          ))}
        </ol>
      ) : null}
    </li>
  );
}

function CommentForm({
  label,
  placeholder,
  initial = "",
  submitLabel,
  onSubmit,
  onCancel,
}: {
  label: string;
  placeholder?: string;
  initial?: string;
  submitLabel: string;
  onSubmit: (body: string) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !body.trim()) return;
    setBusy(true);
    const ok = await onSubmit(body);
    setBusy(false);
    if (ok && !onCancel) setBody("");
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2.5">
      <Textarea
        label={label}
        rows={3}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder={placeholder}
        maxLength={COMMENT_MAX_LENGTH}
        hint="**bold**, _italic_, `code` and [links](https://…) work."
        autoFocus={!!onCancel}
        required
      />
      <div className="flex gap-2">
        <Button type="submit" aria-disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
