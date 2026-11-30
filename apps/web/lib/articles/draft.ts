import type { ArticleStatus, ReviewDecision, RevisionStatus } from "@needcode/db/enums";
import { MAX_ARTICLE_TAGS } from "@needcode/db/rules";

// Rules for article drafts, shared by the editor (instant feedback) and the server (the real
// check). Plain module: safe in client components. See docs/editor.md.

export const TITLE_MAX_LENGTH = 150;
/** About 15,000 words: far more than any article needs, small enough to render quickly. */
export const BODY_MAX_LENGTH = 100_000;
export const MAX_TAGS = MAX_ARTICLE_TAGS;
export const SLUG_MAX_LENGTH = 80;

/** Statuses a writer can edit in the editor. Published articles get revisions instead (#17). */
export const EDITABLE_STATUSES = [
  "DRAFT",
  "CHANGES_REQUESTED",
] as const satisfies readonly ArticleStatus[];

export function isEditableStatus(status: ArticleStatus): boolean {
  return (EDITABLE_STATUSES as readonly ArticleStatus[]).includes(status);
}

/** What the writer sees for each status. */
export const STATUS_LABELS: Record<ArticleStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  IN_REVIEW: "In review",
  CHANGES_REQUESTED: "Changes requested",
  REJECTED: "Rejected",
  SCHEDULED: "Scheduled",
  PUBLISHED: "Published",
  ARCHIVED: "Archived",
};

/** The editable fields of a draft, as the editor sends them. */
export type DraftFields = {
  title: string;
  bodyMarkdown: string;
  coverUrl: string | null;
  topicId: string | null;
  tags: string[];
};

export type DraftField = keyof DraftFields;

export type DraftProblem = { field: DraftField; message: string };

/**
 * A URL-safe slug from a title: lowercase ASCII letters, digits and single hyphens, cut at a
 * hyphen to at most `SLUG_MAX_LENGTH`. "untitled" when nothing usable is left.
 */
export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // accents: "café" → "cafe"
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "") // "Don't" → "dont", not "don-t"
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) return "untitled";
  if (slug.length <= SLUG_MAX_LENGTH) return slug;
  const cut = slug.slice(0, SLUG_MAX_LENGTH + 1);
  const lastHyphen = cut.lastIndexOf("-");
  return (lastHyphen > 20 ? cut.slice(0, lastHyphen) : cut.slice(0, SLUG_MAX_LENGTH)).replace(
    /-+$/,
    "",
  );
}

/** "#Caching" → "caching". Tag slugs are lowercase letters, digits and inner hyphens. */
export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, "").trim().toLowerCase().replace(/\s+/g, "-");
}

/** "systemdesign, #Caching,, redis" → ["systemdesign", "caching", "redis"], without repeats. */
export function parseTagList(raw: string): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const tag = normalizeTag(part);
    if (tag) seen.add(tag);
  }
  return [...seen];
}

const TAG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Checks and normalizes what the editor sent. Never trust its types: the server action can be
 * called with anything. `knownTags` are the tag slugs that exist; only those can be used.
 * Returns the cleaned fields, or the first problem found.
 */
export function validateDraft(
  input: unknown,
  { knownTags }: { knownTags?: ReadonlySet<string> } = {},
): { ok: true; fields: DraftFields } | { ok: false; problem: DraftProblem } {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const fail = (field: DraftField, message: string) =>
    ({ ok: false, problem: { field, message } }) as const;

  if (typeof raw.title !== "string") return fail("title", "The title is missing.");
  // One line: newlines in a title would only come from pasting.
  const title = raw.title.replace(/\s+/g, " ").trim();
  if (title.length > TITLE_MAX_LENGTH) {
    return fail("title", `Keep the title under ${TITLE_MAX_LENGTH} characters.`);
  }

  if (typeof raw.bodyMarkdown !== "string") return fail("bodyMarkdown", "The article is missing.");
  const bodyMarkdown = raw.bodyMarkdown.replace(/\r\n?/g, "\n");
  if (bodyMarkdown.length > BODY_MAX_LENGTH) {
    return fail(
      "bodyMarkdown",
      `The article is too long (over ${BODY_MAX_LENGTH.toLocaleString("en")} characters). Split it into parts.`,
    );
  }

  let coverUrl: string | null = null;
  if (raw.coverUrl !== null && raw.coverUrl !== undefined && raw.coverUrl !== "") {
    if (typeof raw.coverUrl !== "string" || raw.coverUrl.length > 500) {
      return fail("coverUrl", "That cover image isn't valid. Upload it again.");
    }
    coverUrl = raw.coverUrl;
  }

  let topicId: string | null = null;
  if (raw.topicId !== null && raw.topicId !== undefined && raw.topicId !== "") {
    if (typeof raw.topicId !== "string" || raw.topicId.length > 64) {
      return fail("topicId", "Pick a topic from the list.");
    }
    topicId = raw.topicId;
  }

  if (!Array.isArray(raw.tags) || raw.tags.some((tag) => typeof tag !== "string")) {
    return fail("tags", "Tags must be a list.");
  }
  const tags = [...new Set((raw.tags as string[]).map(normalizeTag).filter(Boolean))];
  if (tags.length > MAX_TAGS) return fail("tags", `Use at most ${MAX_TAGS} tags.`);
  for (const tag of tags) {
    if (tag.length > 30 || !TAG_PATTERN.test(tag)) {
      return fail("tags", `“${tag.slice(0, 30)}” isn't a valid tag.`);
    }
    if (knownTags && !knownTags.has(tag)) {
      return fail("tags", `There's no #${tag} tag yet. Pick one from the suggestions.`);
    }
  }

  return { ok: true, fields: { title, bodyMarkdown, coverUrl, topicId, tags } };
}

/** Whether a new, never-saved draft has anything worth saving yet. */
export function hasContent(fields: DraftFields): boolean {
  return (
    fields.title.trim() !== "" ||
    fields.bodyMarkdown.trim() !== "" ||
    fields.coverUrl !== null ||
    fields.topicId !== null ||
    fields.tags.length > 0
  );
}

export type TopicGroup = { id: string; track: string; topics: { id: string; title: string }[] };
export type TagOption = { slug: string; name: string };

/** The tags typed in the editor that can be saved: existing ones, at most `MAX_TAGS`. */
export function savableTags(value: string, known: ReadonlySet<string>): string[] {
  return parseTagList(value)
    .filter((tag) => known.has(tag))
    .slice(0, MAX_TAGS);
}

/** The shortest title and body that can be sent for review. Drafts can be anything. */
export const SUBMIT_MIN_TITLE_LENGTH = 5;
export const SUBMIT_MIN_BODY_LENGTH = 200;

/**
 * Why this can't be sent for review yet, or null if it can. The server checks the saved
 * article; the editor checks first so the writer gets the message without a round trip.
 */
export function submissionProblem(
  fields: Pick<DraftFields, "title" | "bodyMarkdown">,
): string | null {
  if (fields.title.trim().length < SUBMIT_MIN_TITLE_LENGTH) {
    return "Give your article a title before submitting it.";
  }
  if (fields.bodyMarkdown.trim().length < SUBMIT_MIN_BODY_LENGTH) {
    return `Write a little more before submitting: at least ${SUBMIT_MIN_BODY_LENGTH} characters.`;
  }
  return null;
}

/** What the writer sees for a revision (an edit to a published article). */
export const REVISION_STATUS_LABELS: Record<RevisionStatus, string> = {
  DRAFT: "Edit in progress",
  PENDING: "Edit in review",
  CHANGES_REQUESTED: "Changes requested on your edit",
  APPROVED: "Edit approved",
  REJECTED: "Edit rejected",
};

/** A reviewer's decision and note, as the author sees it. Reviewers stay anonymous. */
export type ReviewNoteView = {
  decision: ReviewDecision;
  note: string | null;
  /** ISO timestamp. */
  createdAt: string;
};

export const DECISION_LABELS: Record<ReviewDecision, string> = {
  APPROVED: "Approved",
  CHANGES_REQUESTED: "Changes requested",
  REJECTED: "Rejected",
};
