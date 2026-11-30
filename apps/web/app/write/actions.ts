"use server";

import { getDb } from "@needcode/db";
import { renderMarkdown } from "@needcode/markdown";
import { BODY_MAX_LENGTH } from "@/lib/articles/draft";
import { saveDraft, type SaveDraftResult } from "@/lib/articles/drafts";
import { saveRevision, submitForReview, type SubmitResult } from "@/lib/articles/review-flow";
import { articleRenderOptions } from "@/lib/articles/render";
import { protectAction } from "@/lib/auth/roles";
import { requireOnboardedUser } from "@/lib/auth/server";
import { mediaConfig } from "@/lib/media/storage";
import { checkRateLimit, retryMessage } from "@/lib/security/rate-limit";

// Server actions for the editor. Anyone can POST to these directly, so each one checks the
// session, rate limits and validates its input again. See docs/editor.md.

export type SaveDraftActionResult =
  SaveDraftResult | { ok: false; problem: "rate_limited" | "signed_out"; message: string };

const SIGNED_OUT = {
  ok: false,
  problem: "signed_out",
  message: "Your session has ended. Sign in again in another tab, then save.",
} as const;

/** Creates (`id: null`) or updates one of the signed-in user's drafts. */
export async function saveDraftAction(input: {
  id: string | null;
  expectedUpdatedAt: string | null;
  fields: unknown;
}): Promise<SaveDraftActionResult> {
  const result = await protectAction(async (): Promise<SaveDraftActionResult> => {
    const user = await requireOnboardedUser();
    const limit = await checkRateLimit("draftSave", { userId: user.id });
    if (!limit.ok) {
      return {
        ok: false,
        problem: "rate_limited",
        message: retryMessage(limit.retryAfterSeconds),
      };
    }
    const id = typeof input?.id === "string" ? input.id : null;
    const expectedUpdatedAt =
      typeof input?.expectedUpdatedAt === "string" ? input.expectedUpdatedAt : null;
    const limitProposals = async () => {
      const proposals = await checkRateLimit("tagProposal", { userId: user.id });
      return proposals.ok
        ? null
        : "You've proposed a lot of new tags today. Use existing tags for now, or try again tomorrow.";
    };
    return saveDraft({ db: getDb(), media: mediaConfig(), limitProposals }, user.id, {
      id,
      expectedUpdatedAt,
      fields: input?.fields,
    });
  });
  return result.ok ? result.data : SIGNED_OUT;
}

/** Saves the signed-in user's edit to one of their published articles, as a revision. */
export async function saveRevisionAction(input: {
  id: string | null;
  expectedUpdatedAt: string | null;
  fields: unknown;
}): Promise<SaveDraftActionResult> {
  const result = await protectAction(async (): Promise<SaveDraftActionResult> => {
    const user = await requireOnboardedUser();
    const limit = await checkRateLimit("draftSave", { userId: user.id });
    if (!limit.ok) {
      return { ok: false, problem: "rate_limited", message: retryMessage(limit.retryAfterSeconds) };
    }
    if (typeof input?.id !== "string") {
      return { ok: false, problem: "not_found", message: "This article doesn't exist." };
    }
    return saveRevision({ db: getDb() }, user.id, {
      articleId: input.id,
      expectedUpdatedAt:
        typeof input.expectedUpdatedAt === "string" ? input.expectedUpdatedAt : null,
      fields: input.fields,
    });
  });
  return result.ok ? result.data : SIGNED_OUT;
}

export type SubmitActionResult =
  SubmitResult | { ok: false; problem: "rate_limited" | "signed_out"; message: string };

/**
 * Sends the signed-in user's article, or their edit to a published one, for review. The
 * editor saves first and passes the version it saved, so exactly that version is submitted.
 */
export async function submitAction(input: {
  id: string;
  expectedUpdatedAt: string | null;
}): Promise<SubmitActionResult> {
  const result = await protectAction(async (): Promise<SubmitActionResult> => {
    const user = await requireOnboardedUser();
    if (typeof input?.id !== "string") {
      return { ok: false, problem: "not_found", message: "This article doesn't exist." };
    }
    const limit = await checkRateLimit("submit", { userId: user.id });
    if (!limit.ok) {
      return { ok: false, problem: "rate_limited", message: retryMessage(limit.retryAfterSeconds) };
    }
    return submitForReview({ db: getDb() }, user, {
      id: input.id,
      expectedUpdatedAt:
        typeof input.expectedUpdatedAt === "string" ? input.expectedUpdatedAt : null,
    });
  });
  return result.ok ? result.data : SIGNED_OUT;
}

export type PreviewResult =
  | { ok: true; html: string; hasMermaid: boolean; readingMinutes: number }
  | { ok: false; message: string };

/**
 * Renders Markdown exactly as the article page will (same renderer, same options). Rendering
 * runs Shiki, so it is limited per user and capped in size.
 */
export async function previewAction(markdown: unknown): Promise<PreviewResult> {
  const result = await protectAction(async (): Promise<PreviewResult> => {
    const user = await requireOnboardedUser();
    if (typeof markdown !== "string") return { ok: false, message: "Nothing to preview." };
    if (markdown.length > BODY_MAX_LENGTH) {
      return { ok: false, message: "The article is too long to preview. Split it into parts." };
    }
    const limit = await checkRateLimit("preview", { userId: user.id });
    if (!limit.ok) return { ok: false, message: retryMessage(limit.retryAfterSeconds) };
    const rendered = await renderMarkdown(markdown, articleRenderOptions());
    return {
      ok: true,
      html: rendered.html,
      hasMermaid: rendered.hasMermaid,
      readingMinutes: rendered.readingMinutes,
    };
  });
  return result.ok ? result.data : { ok: false, message: SIGNED_OUT.message };
}
