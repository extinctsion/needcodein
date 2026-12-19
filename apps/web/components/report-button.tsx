"use client";

import NextLink from "@/components/ui/next-link";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button, Textarea } from "@/components/ui";
import { REPORT_NOTE_MAX_LENGTH } from "@/lib/moderation/report-limits";
import type { ReportReason, ReportTargetType } from "@needcode/db/enums";
import { onboardingPath } from "@/lib/routes";

// "Report" on an article or comment: a dialog with a reason and an optional note, sent to
// POST /api/reports for the admin moderation queue. See docs/moderation.md.

const REASONS: { value: ReportReason; label: string; hint: string }[] = [
  { value: "SPAM", label: "Spam", hint: "Ads, self-promotion or links unrelated to the topic." },
  { value: "ABUSE", label: "Abuse", hint: "Harassment, hate or personal attacks." },
  { value: "PLAGIARISM", label: "Plagiarism", hint: "Copied from somewhere else without credit." },
  { value: "OTHER", label: "Something else", hint: "Tell us below." },
];

type Notice = { text: string; link?: { href: string; label: string } } | null;

export function ReportButton({
  targetType,
  targetId,
  signedIn,
  signInHref,
  returnTo,
  className,
}: {
  targetType: ReportTargetType;
  targetId: string;
  signedIn: boolean;
  /** Where signed-out readers go to sign in (and come back). */
  signInHref: string;
  /** The page to come back to after choosing a username. */
  returnTo: string;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [done, setDone] = useState<string | null>(null);
  const id = useId();
  const noun = targetType === "ARTICLE" ? "article" : "comment";

  if (!signedIn) {
    return (
      <NextLink href={signInHref} className={className}>
        Report
      </NextLink>
    );
  }
  if (done) {
    return (
      <span role="status" className={className}>
        {done}
      </span>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!reason) return setNotice({ text: "Choose a reason." });
    if (reason === "OTHER" && !note.trim()) return setNotice({ text: "Tell us what's wrong." });
    setBusy(true);
    setNotice(null);
    const response = await fetch("/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ targetType, targetId, reason, note: note.trim() || null }),
    }).catch(() => null);
    const json = response ? await response.json().catch(() => null) : null;
    setBusy(false);
    if (response?.ok) {
      dialog.current?.close();
      setDone(
        json?.status === "already_reported"
          ? "Already reported. Moderators will take a look."
          : "Reported. Thanks, moderators will take a look.",
      );
    } else if (json?.error === "unauthenticated") {
      setNotice({
        text: "Your session has ended.",
        link: { href: signInHref, label: "Sign in again" },
      });
    } else if (json?.error === "username_required") {
      setNotice({
        text: "Choose a username to report.",
        link: { href: onboardingPath(returnTo), label: "Choose a username" },
      });
    } else {
      setNotice({
        text: json?.message ?? "Couldn't send that. Check your connection and try again.",
      });
    }
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className={className}
      >
        Report
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-card-lg border border-border bg-surface p-0 text-text backdrop:bg-black/50"
      >
        <form onSubmit={submit} className="flex flex-col gap-4 p-5 sm:p-6">
          <h2 id={`${id}-title`} className="m-0 text-xl font-semibold">
            Report this {noun}
          </h2>
          <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
            <legend className="mb-2 text-sm font-semibold">What&rsquo;s wrong with it?</legend>
            {REASONS.map((option) => (
              <label
                key={option.value}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control px-2 py-2 hover:bg-sunk"
              >
                <input
                  type="radio"
                  name={`${id}-reason`}
                  value={option.value}
                  checked={reason === option.value}
                  onChange={() => setReason(option.value)}
                  className="mt-1 size-4 accent-[var(--color-accent)]"
                />
                <span className="flex flex-col">
                  <span className="text-[15px] font-semibold">{option.label}</span>
                  <span className="text-[13px] text-muted">{option.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <Textarea
            label={reason === "OTHER" ? "Details" : "Details (optional)"}
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={REPORT_NOTE_MAX_LENGTH}
            required={reason === "OTHER"}
            hint="Only moderators see this."
          />
          <p role="status" className="m-0 text-sm text-accent-text empty:hidden">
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
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => dialog.current?.close()}>
              Cancel
            </Button>
            <Button type="submit" aria-disabled={busy}>
              Send report
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
