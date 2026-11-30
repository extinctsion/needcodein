import type { ArticleStatus, ReviewDecision, RevisionStatus } from "@needcode/db/enums";
import { MAX_ARTICLE_TAGS, MAX_PROPOSED_TAGS } from "@needcode/db/rules";

// Rules for article drafts, shared by the editor (instant feedback) and the server (the real
// check). Plain module: safe in client components. See docs/editor.md.

export const TITLE_MAX_LENGTH = 150;
/** About 15,000 words: far more than any article needs, small enough to render quickly. */
export const BODY_MAX_LENGTH = 100_000;
export const MAX_TAGS = MAX_ARTICLE_TAGS;
export { MAX_PROPOSED_TAGS };
export const TAG_MAX_LENGTH = 30;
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
  /** New tag slugs the author asks for; an admin approves them during review. Author-only. */
  proposedTags: string[];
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

/** Whether a normalized slug can be a tag: lowercase letters, digits, inner hyphens, 30 max. */
export function isValidTag(tag: string): boolean {
  return tag.length <= TAG_MAX_LENGTH && TAG_PATTERN.test(tag);
}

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

  const tagList = (value: unknown) =>
    Array.isArray(value) && value.every((tag) => typeof tag === "string")
      ? [...new Set((value as string[]).map(normalizeTag).filter(Boolean))]
      : null;
  const listed = tagList(raw.tags);
  // Missing means none: revisions and older clients don't send proposals.
  const proposedListed = raw.proposedTags === undefined ? [] : tagList(raw.proposedTags);
  if (!listed || !proposedListed) return fail("tags", "Tags must be a list.");
  for (const tag of [...listed, ...proposedListed]) {
    if (!isValidTag(tag))
      return fail("tags", `“${tag.slice(0, TAG_MAX_LENGTH)}” isn't a valid tag.`);
  }
  // A proposal that already exists is just a tag.
  const tags = [...new Set([...listed, ...proposedListed.filter((tag) => knownTags?.has(tag))])];
  const proposedTags = proposedListed.filter((tag) => !tags.includes(tag));
  if (knownTags) {
    const missing = tags.find((tag) => !knownTags.has(tag));
    if (missing)
      return fail("tags", `There's no #${missing} tag yet. Pick one from the suggestions.`);
  }
  if (proposedTags.length > MAX_PROPOSED_TAGS) {
    return fail("tags", `Propose at most ${MAX_PROPOSED_TAGS} new tags.`);
  }
  if (tags.length + proposedTags.length > MAX_TAGS) {
    return fail("tags", `Use at most ${MAX_TAGS} tags, new ones included.`);
  }

  return {
    ok: true,
    fields: { title, bodyMarkdown, coverUrl, topicId, tags, proposedTags },
  };
}

/** Whether a new, never-saved draft has anything worth saving yet. */
export function hasContent(fields: DraftFields): boolean {
  return (
    fields.title.trim() !== "" ||
    fields.bodyMarkdown.trim() !== "" ||
    fields.coverUrl !== null ||
    fields.topicId !== null ||
    fields.tags.length > 0 ||
    fields.proposedTags.length > 0
  );
}

export type TopicGroup = { id: string; track: string; topics: { id: string; title: string }[] };
export type TagOption = { slug: string; name: string };

/**
 * The tags typed in the editor that can be saved: existing ones, plus up to `MAX_PROPOSED_TAGS`
 * new ones, at most `MAX_TAGS` in all. A new tag counts once it is followed by a comma, so
 * autosave doesn't propose every half-typed word ("r", "re", "red"...).
 */
export function savableTags(
  value: string,
  known: ReadonlySet<string>,
): Pick<DraftFields, "tags" | "proposedTags"> {
  const typing = /,\s*$/.test(value) ? "" : normalizeTag(value.slice(value.lastIndexOf(",") + 1));
  const tags: string[] = [];
  const proposedTags: string[] = [];
  for (const tag of parseTagList(value)) {
    if (tags.length + proposedTags.length >= MAX_TAGS) break;
    if (known.has(tag)) tags.push(tag);
    else if (tag !== typing && isValidTag(tag) && proposedTags.length < MAX_PROPOSED_TAGS) {
      proposedTags.push(tag);
    }
  }
  return { tags, proposedTags };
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
