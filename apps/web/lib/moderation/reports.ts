import type { PrismaClient } from "@needcode/db";
import type { ReportReason, ReportTargetType } from "@needcode/db/enums";
import { REPORT_NOTE_MAX_LENGTH } from "./report-limits";

// Reporting an article or a comment (PRD §5.6, issue #25). Reports land in the admin app's
// moderation queue (OPEN, newest first). See docs/moderation.md.

export { REPORT_NOTE_MAX_LENGTH };

export const REPORT_REASONS = [
  "SPAM",
  "ABUSE",
  "PLAGIARISM",
  "OTHER",
] as const satisfies readonly ReportReason[];
export const REPORT_TARGETS = ["ARTICLE", "COMMENT"] as const satisfies readonly ReportTargetType[];

export type ReportInput = {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  note?: string | null;
};

export type ReportProblem = "not_found" | "own" | "note_required" | "note_too_long";
export type ReportResult = { status: "created" | "already_reported" } | { problem: ReportProblem };

export type ReportsDb = Pick<PrismaClient, "article" | "comment" | "report" | "$transaction">;

/** Author of the target if anyone may see it: a published article, or a visible comment on one. */
async function targetAuthor(db: ReportsDb, { targetType, targetId }: ReportInput) {
  const row =
    targetType === "ARTICLE"
      ? await db.article.findFirst({
          where: { id: targetId, status: "PUBLISHED" },
          select: { authorId: true },
        })
      : await db.comment.findFirst({
          where: {
            id: targetId,
            deletedAt: null,
            hiddenAt: null,
            article: { status: "PUBLISHED" },
          },
          select: { authorId: true },
        });
  return row?.authorId ?? null;
}

/**
 * Files a report. A reader has at most one OPEN report per target: repeating it answers
 * `already_reported` and changes nothing. Once moderators resolve or dismiss it, a new one is allowed.
 */
export async function createReport(
  db: ReportsDb,
  reporterId: string,
  input: ReportInput,
): Promise<ReportResult> {
  const note = input.note?.trim() || null;
  if (input.reason === "OTHER" && !note) return { problem: "note_required" };
  if (note && note.length > REPORT_NOTE_MAX_LENGTH) return { problem: "note_too_long" };

  const authorId = await targetAuthor(db, input);
  if (!authorId) return { problem: "not_found" };
  if (authorId === reporterId) return { problem: "own" };

  const target =
    input.targetType === "ARTICLE" ? { articleId: input.targetId } : { commentId: input.targetId };
  return db.$transaction(async (tx) => {
    // Serialises this reporter's reports on this target, so two quick clicks can't open two.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`report:${reporterId}:${input.targetId}`}))`;
    const open = await tx.report.findFirst({
      where: { reporterId, status: "OPEN", ...target },
      select: { id: true },
    });
    if (open) return { status: "already_reported" as const };
    await tx.report.create({
      data: { reporterId, targetType: input.targetType, reason: input.reason, note, ...target },
    });
    return { status: "created" as const };
  });
}

export const REPORT_PROBLEMS: Record<ReportProblem, { status: number; message: string }> = {
  not_found: { status: 404, message: "That article or comment isn't available." },
  own: { status: 400, message: "You can't report your own writing." },
  note_required: { status: 400, message: "Tell us what's wrong." },
  note_too_long: {
    status: 400,
    message: `Keep the note under ${REPORT_NOTE_MAX_LENGTH} characters.`,
  },
};
