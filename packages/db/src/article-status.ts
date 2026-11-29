import type { ArticleStatus, RevisionStatus, Role } from "./generated/prisma/enums";

// Who may move an article or a revision from one status to another. Shared by needcode.in
// (authors) and admin.needcode.in (reviewers and admins), so both enforce the same rules.
// Pure functions: no database access. See docs/articles.md.
//
//   DRAFT ──submit──▶ SUBMITTED ──open──▶ IN_REVIEW ──▶ PUBLISHED | CHANGES_REQUESTED | REJECTED
//   IN_REVIEW ──schedule──▶ SCHEDULED ──at scheduledFor, or "publish now"──▶ PUBLISHED
//   SCHEDULED ──unschedule──▶ IN_REVIEW
//   CHANGES_REQUESTED ──resubmit──▶ SUBMITTED
//   PUBLISHED ──archive──▶ ARCHIVED ──restore──▶ PUBLISHED
//   DRAFT ──publish directly──▶ PUBLISHED (admins, e.g. team articles)

/**
 * - `author`: the article's own author.
 * - `reviewer`: someone with the REVIEWER role or higher, reviewing someone else's article.
 * - `admin`: someone with the ADMIN role.
 */
export type TransitionActor = "author" | "reviewer" | "admin";

type Rules<S extends string> = Record<S, Partial<Record<S, TransitionActor>>>;

export const ARTICLE_TRANSITIONS: Rules<ArticleStatus> = {
  DRAFT: { SUBMITTED: "author", PUBLISHED: "admin" },
  SUBMITTED: { IN_REVIEW: "reviewer" },
  IN_REVIEW: {
    PUBLISHED: "reviewer",
    SCHEDULED: "reviewer",
    CHANGES_REQUESTED: "reviewer",
    REJECTED: "reviewer",
  },
  // The scheduled job publishes without an actor: the reviewer's check happened when scheduling.
  SCHEDULED: { PUBLISHED: "reviewer", IN_REVIEW: "reviewer" },
  CHANGES_REQUESTED: { SUBMITTED: "author" },
  REJECTED: {},
  PUBLISHED: { ARCHIVED: "admin" },
  ARCHIVED: { PUBLISHED: "admin" },
};

export const REVISION_TRANSITIONS: Rules<RevisionStatus> = {
  DRAFT: { PENDING: "author" },
  PENDING: { APPROVED: "reviewer", CHANGES_REQUESTED: "reviewer", REJECTED: "reviewer" },
  CHANGES_REQUESTED: { PENDING: "author" },
  APPROVED: {},
  REJECTED: {},
};

/** Statuses in which an author can still edit an article's own fields. */
export const AUTHOR_EDITABLE_ARTICLE_STATUSES = [
  "DRAFT",
  "CHANGES_REQUESTED",
] as const satisfies readonly ArticleStatus[];

/** A revision in one of these is "open": an article has at most one (unique index in SQL). */
export const OPEN_REVISION_STATUSES = [
  "DRAFT",
  "PENDING",
  "CHANGES_REQUESTED",
] as const satisfies readonly RevisionStatus[];

/** Revision statuses the author can still edit. */
export const AUTHOR_EDITABLE_REVISION_STATUSES = [
  "DRAFT",
  "CHANGES_REQUESTED",
] as const satisfies readonly RevisionStatus[];

const ROLE_RANK: Record<Role, number> = { USER: 0, REVIEWER: 1, ADMIN: 2 };

export type TransitionCheck = {
  /** Who is acting. */
  actor: { id: string; role: Role };
  /** The article's author. */
  authorId: string;
};

export type TransitionResult =
  { ok: true } | { ok: false; reason: "not_allowed" | "forbidden" | "own_article" };

function check<S extends string>(
  rules: Rules<S>,
  from: S,
  to: S,
  { actor, authorId }: TransitionCheck,
): TransitionResult {
  const needed = rules[from]?.[to];
  if (!needed) return { ok: false, reason: "not_allowed" };
  const isAuthor = actor.id === authorId;
  switch (needed) {
    case "author":
      return isAuthor ? { ok: true } : { ok: false, reason: "forbidden" };
    case "reviewer":
      if (ROLE_RANK[actor.role] < ROLE_RANK.REVIEWER) return { ok: false, reason: "forbidden" };
      // Nobody reviews their own writing, admins included.
      return isAuthor ? { ok: false, reason: "own_article" } : { ok: true };
    case "admin":
      return actor.role === "ADMIN" ? { ok: true } : { ok: false, reason: "forbidden" };
  }
}

/**
 * Whether `actor` may move an article from `from` to `to`.
 * `not_allowed`: no such transition. `forbidden`: wrong person or role.
 * `own_article`: reviewers can't review their own article.
 */
export function canTransitionArticle(
  from: ArticleStatus,
  to: ArticleStatus,
  who: TransitionCheck,
): TransitionResult {
  return check(ARTICLE_TRANSITIONS, from, to, who);
}

/** Whether `actor` may move a revision of an article by `authorId` from `from` to `to`. */
export function canTransitionRevision(
  from: RevisionStatus,
  to: RevisionStatus,
  who: TransitionCheck,
): TransitionResult {
  return check(REVISION_TRANSITIONS, from, to, who);
}
