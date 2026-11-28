import { DECISION_LABELS, type ReviewNoteView } from "@/lib/articles/draft";
import { cn } from "@/lib/cn";

/** A reviewer's note to the author. The note is plain text: shown as typed, never as HTML. */
export function ReviewerNote({
  note,
  className,
}: {
  /** `onEdit`: the note is about an edit to a published article. */
  note: ReviewNoteView & { onEdit?: boolean };
  className?: string;
}) {
  const date = new Date(note.createdAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return (
    <figure className={cn("m-0 rounded-control border border-border bg-sunk px-4 py-3", className)}>
      <figcaption className="text-[13px] font-semibold text-muted">
        Reviewer{note.onEdit ? " (on your edit)" : ""} · {DECISION_LABELS[note.decision]} ·{" "}
        <time dateTime={note.createdAt}>{date}</time>
      </figcaption>
      {note.note ? (
        <blockquote className="m-0 mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-text">
          {note.note}
        </blockquote>
      ) : null}
    </figure>
  );
}
