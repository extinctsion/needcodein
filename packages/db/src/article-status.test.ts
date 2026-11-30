import { describe, expect, it } from "vitest";
import {
  ARTICLE_TRANSITIONS,
  REVISION_TRANSITIONS,
  canTransitionArticle,
  canTransitionRevision,
} from "./article-status";
import { ArticleStatus, RevisionStatus } from "./generated/prisma/enums";

const author = { id: "author", role: "USER" as const };
const reviewer = { id: "rev", role: "REVIEWER" as const };
const admin = { id: "admin", role: "ADMIN" as const };
const user = { id: "someone", role: "USER" as const };
const as = (actor: { id: string; role: "USER" | "REVIEWER" | "ADMIN" }) => ({
  actor,
  authorId: "author",
});

describe("article transitions", () => {
  it("covers every status", () => {
    expect(Object.keys(ARTICLE_TRANSITIONS).sort()).toEqual(Object.values(ArticleStatus).sort());
    expect(Object.keys(REVISION_TRANSITIONS).sort()).toEqual(Object.values(RevisionStatus).sort());
  });

  it("lets authors submit and resubmit their own articles", () => {
    expect(canTransitionArticle("DRAFT", "SUBMITTED", as(author))).toEqual({ ok: true });
    expect(canTransitionArticle("CHANGES_REQUESTED", "SUBMITTED", as(author))).toEqual({
      ok: true,
    });
    expect(canTransitionArticle("DRAFT", "SUBMITTED", as(user))).toEqual({
      ok: false,
      reason: "forbidden",
    });
  });

  it("never lets authors publish, review or skip review", () => {
    for (const to of ["IN_REVIEW", "PUBLISHED", "REJECTED", "CHANGES_REQUESTED"] as const) {
      expect(canTransitionArticle("SUBMITTED", to, as(author)).ok).toBe(false);
      expect(canTransitionArticle("DRAFT", to, as(author)).ok).toBe(false);
    }
    expect(canTransitionArticle("REJECTED", "SUBMITTED", as(author))).toEqual({
      ok: false,
      reason: "not_allowed",
    });
    expect(canTransitionArticle("PUBLISHED", "DRAFT", as(author)).ok).toBe(false);
  });

  it("lets reviewers review other people's articles, not their own", () => {
    expect(canTransitionArticle("SUBMITTED", "IN_REVIEW", as(reviewer))).toEqual({ ok: true });
    for (const to of ["PUBLISHED", "CHANGES_REQUESTED", "REJECTED"] as const) {
      expect(canTransitionArticle("IN_REVIEW", to, as(reviewer))).toEqual({ ok: true });
      expect(canTransitionArticle("IN_REVIEW", to, as(user))).toEqual({
        ok: false,
        reason: "forbidden",
      });
    }
    const own = { actor: reviewer, authorId: reviewer.id };
    expect(canTransitionArticle("IN_REVIEW", "PUBLISHED", own)).toEqual({
      ok: false,
      reason: "own_article",
    });
    expect(
      canTransitionArticle("IN_REVIEW", "PUBLISHED", { actor: admin, authorId: admin.id }).ok,
    ).toBe(false);
  });

  it("lets reviewers schedule, unschedule and publish early, never authors", () => {
    for (const [from, to] of [
      ["IN_REVIEW", "SCHEDULED"],
      ["SCHEDULED", "PUBLISHED"],
      ["SCHEDULED", "IN_REVIEW"],
    ] as const) {
      expect(canTransitionArticle(from, to, as(reviewer))).toEqual({ ok: true });
      expect(canTransitionArticle(from, to, as(author)).ok).toBe(false);
    }
    expect(canTransitionArticle("SUBMITTED", "SCHEDULED", as(reviewer)).ok).toBe(false);
    expect(canTransitionArticle("SCHEDULED", "DRAFT", as(author)).ok).toBe(false);
  });

  it("leaves archiving and direct publishing to admins", () => {
    expect(canTransitionArticle("PUBLISHED", "ARCHIVED", as(admin))).toEqual({ ok: true });
    expect(canTransitionArticle("ARCHIVED", "PUBLISHED", as(admin))).toEqual({ ok: true });
    expect(canTransitionArticle("PUBLISHED", "ARCHIVED", as(reviewer)).ok).toBe(false);
    expect(
      canTransitionArticle("DRAFT", "PUBLISHED", { actor: admin, authorId: admin.id }),
    ).toEqual({ ok: true });
    expect(canTransitionArticle("DRAFT", "PUBLISHED", as(reviewer)).ok).toBe(false);
  });
});

describe("revision transitions", () => {
  it("lets authors submit and resubmit their revisions", () => {
    expect(canTransitionRevision("DRAFT", "PENDING", as(author))).toEqual({ ok: true });
    expect(canTransitionRevision("CHANGES_REQUESTED", "PENDING", as(author))).toEqual({ ok: true });
    expect(canTransitionRevision("DRAFT", "PENDING", as(user)).ok).toBe(false);
    expect(canTransitionRevision("DRAFT", "APPROVED", as(author)).ok).toBe(false);
  });

  it("lets reviewers decide on pending revisions of other people's articles", () => {
    for (const to of ["APPROVED", "CHANGES_REQUESTED", "REJECTED"] as const) {
      expect(canTransitionRevision("PENDING", to, as(reviewer))).toEqual({ ok: true });
      expect(canTransitionRevision("DRAFT", to, as(reviewer)).ok).toBe(false);
    }
    expect(
      canTransitionRevision("PENDING", "APPROVED", { actor: reviewer, authorId: reviewer.id }).ok,
    ).toBe(false);
  });

  it("treats approved and rejected revisions as final", () => {
    for (const to of Object.values(RevisionStatus)) {
      expect(canTransitionRevision("APPROVED", to, as(admin)).ok).toBe(false);
      expect(canTransitionRevision("REJECTED", to, as(admin)).ok).toBe(false);
    }
  });
});
