import {
  AUTHOR_EDITABLE_REVISION_STATUSES,
  OPEN_REVISION_STATUSES,
  canTransitionArticle,
  canTransitionRevision,
  type PrismaClient,
  type Role,
} from "@needcode/db";
import { submissionProblem, validateDraft } from "./draft";
import { failure, invalid, isUniqueViolation, type SaveDraftResult } from "./drafts";

// Edits to published articles (revisions) and sending work for review. Status changes follow
// the shared rules in @needcode/db (`canTransitionArticle`, `canTransitionRevision`), the same
// ones the admin app uses. See docs/articles.md.

export type SaveRevisionInput = {
  articleId: string;
  /** The open revision's `updatedAt` the editor last saw, or null if it had none. */
  expectedUpdatedAt: string | null;
  fields: unknown;
};

/**
 * Saves the author's edit to one of their published articles as a revision. The live article
 * isn't touched. Creates the revision on the first save; afterwards updates it with the same
 * compare-and-set on `updatedAt` as drafts. Only the title and body can be revised.
 */
export async function saveRevision(
  { db, now: clock }: { db: PrismaClient; now?: () => Date },
  authorId: string,
  input: SaveRevisionInput,
): Promise<SaveDraftResult> {
  const now = clock?.() ?? new Date();
  const raw = (typeof input.fields === "object" && input.fields !== null ? input.fields : {}) as {
    title?: unknown;
    bodyMarkdown?: unknown;
  };
  const validated = validateDraft({
    title: raw.title,
    bodyMarkdown: raw.bodyMarkdown,
    coverUrl: null,
    topicId: null,
    tags: [],
  });
  if (!validated.ok) return invalid(validated.problem);
  const { title, bodyMarkdown } = validated.fields;

  const article = await db.article.findFirst({
    where: { id: input.articleId, authorId },
    select: { id: true, status: true },
  });
  if (!article) return failure("not_found");
  if (article.status !== "PUBLISHED") return failure("not_editable");

  const open = await db.articleRevision.findFirst({
    where: { articleId: article.id, status: { in: [...OPEN_REVISION_STATUSES] } },
    select: { id: true, status: true, updatedAt: true },
  });

  if (!open) {
    // Another tab may have started (or finished) an edit this editor hasn't seen.
    if (input.expectedUpdatedAt !== null) return failure("conflict");
    try {
      const created = await db.articleRevision.create({
        data: {
          articleId: article.id,
          title,
          bodyMarkdown,
          status: "DRAFT",
          createdAt: now,
          updatedAt: now,
        },
        select: { status: true },
      });
      return { ok: true, id: article.id, status: created.status, updatedAt: now.toISOString() };
    } catch (error) {
      // The partial unique index: another tab created an open revision first.
      if (isUniqueViolation(error)) return failure("conflict");
      throw error;
    }
  }

  if (!(AUTHOR_EDITABLE_REVISION_STATUSES as readonly string[]).includes(open.status)) {
    return {
      ok: false,
      problem: "not_editable",
      message: "Your edit is with the reviewers, so it can't be changed until they reply.",
    };
  }
  if (open.updatedAt.toISOString() !== input.expectedUpdatedAt) return failure("conflict");

  const updated = await db.articleRevision.updateMany({
    where: {
      id: open.id,
      status: { in: [...AUTHOR_EDITABLE_REVISION_STATUSES] },
      updatedAt: open.updatedAt,
    },
    data: { title, bodyMarkdown, updatedAt: now },
  });
  if (updated.count === 0) return failure("conflict");
  return { ok: true, id: article.id, status: open.status, updatedAt: now.toISOString() };
}

export type SubmitProblem = "not_found" | "not_allowed" | "conflict" | "incomplete" | "unchanged";

export type SubmitResult =
  | { ok: true; kind: "article" | "revision" }
  | { ok: false; problem: SubmitProblem; message: string };

const SUBMIT_MESSAGES: Record<Exclude<SubmitProblem, "incomplete">, string> = {
  not_found: "This article doesn't exist any more, or isn't yours.",
  not_allowed: "This can't be submitted right now. It may already be with the reviewers.",
  conflict:
    "This article changed somewhere else (another tab or device). Reload, check it, then submit.",
  unchanged: "Your edit is the same as the published article. Change something first.",
};

const submitFailure = (problem: Exclude<SubmitProblem, "incomplete">): SubmitResult => ({
  ok: false,
  problem,
  message: SUBMIT_MESSAGES[problem],
});

/**
 * Sends the author's article (DRAFT or CHANGES_REQUESTED → SUBMITTED) or, for a published one,
 * its open revision (DRAFT or CHANGES_REQUESTED → PENDING) for review.
 *
 * `expectedUpdatedAt` must be the version the author last saved and saw: what is submitted is
 * exactly what they were looking at. The saved text is checked, never anything from the client.
 */
export async function submitForReview(
  { db, now: clock }: { db: PrismaClient; now?: () => Date },
  actor: { id: string; role: Role },
  input: { id: string; expectedUpdatedAt: string | null },
): Promise<SubmitResult> {
  const now = clock?.() ?? new Date();
  const article = await db.article.findFirst({
    where: { id: input.id, authorId: actor.id },
    select: {
      id: true,
      authorId: true,
      status: true,
      updatedAt: true,
      title: true,
      bodyMarkdown: true,
    },
  });
  if (!article) return submitFailure("not_found");
  const who = { actor, authorId: article.authorId };

  if (article.status !== "PUBLISHED") {
    if (!canTransitionArticle(article.status, "SUBMITTED", who).ok) {
      return submitFailure("not_allowed");
    }
    if (article.updatedAt.toISOString() !== input.expectedUpdatedAt) {
      return submitFailure("conflict");
    }
    const problem = submissionProblem(article);
    if (problem) return { ok: false, problem: "incomplete", message: problem };
    const updated = await db.article.updateMany({
      where: { id: article.id, status: article.status, updatedAt: article.updatedAt },
      data: { status: "SUBMITTED", submittedAt: now, updatedAt: now },
    });
    return updated.count === 1 ? { ok: true, kind: "article" } : submitFailure("conflict");
  }

  const revision = await db.articleRevision.findFirst({
    where: { articleId: article.id, status: { in: [...OPEN_REVISION_STATUSES] } },
    select: { id: true, status: true, updatedAt: true, title: true, bodyMarkdown: true },
  });
  if (!revision || !canTransitionRevision(revision.status, "PENDING", who).ok) {
    return submitFailure("not_allowed");
  }
  if (revision.updatedAt.toISOString() !== input.expectedUpdatedAt) {
    return submitFailure("conflict");
  }
  const problem = submissionProblem(revision);
  if (problem) return { ok: false, problem: "incomplete", message: problem };
  if (revision.title === article.title && revision.bodyMarkdown === article.bodyMarkdown) {
    return submitFailure("unchanged");
  }
  const updated = await db.articleRevision.updateMany({
    where: { id: revision.id, status: revision.status, updatedAt: revision.updatedAt },
    data: { status: "PENDING", submittedAt: now, updatedAt: now },
  });
  return updated.count === 1 ? { ok: true, kind: "revision" } : submitFailure("conflict");
}
