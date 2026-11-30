import {
  OPEN_REVISION_STATUSES,
  type ArticleStatus,
  type PrismaClient,
  type ReviewDecision,
  type RevisionStatus,
} from "@needcode/db";
import { findUsableMedia } from "@/lib/media/uploads";
import type { MediaConfig } from "@/lib/media/storage";
import {
  EDITABLE_STATUSES,
  isEditableStatus,
  MAX_TAGS,
  normalizeTag,
  slugify,
  validateDraft,
  type DraftFields,
  type DraftProblem,
  type ReviewNoteView,
  type TagOption,
  type TopicGroup,
} from "./draft";

// Saving and loading drafts, independent of HTTP (the server actions are in app/write).
// Every function takes the signed-in user's id and only touches that user's articles.

export type DraftDeps = {
  db: PrismaClient;
  /** Media settings, or null when uploads aren't configured (then no cover can be set). */
  media: Pick<MediaConfig, "publicUrl"> | null;
  now?: () => Date;
  /**
   * Counts a save that adds new tag proposals against the author's rate limit. Returns the
   * message to show when over it, else null. Omitted: no limit (tests).
   */
  limitProposals?: () => Promise<string | null>;
};

export type SaveDraftInput = {
  /** Null for a new draft. */
  id: string | null;
  /**
   * `updatedAt` from the last save this editor saw, as an ISO string (null for a new draft). If
   * the article changed since (another tab), the save is refused instead of overwriting it.
   */
  expectedUpdatedAt: string | null;
  fields: unknown;
};

export type SaveDraftProblem = "invalid" | "not_found" | "not_editable" | "conflict";

export type SaveDraftResult =
  | { ok: true; id: string; updatedAt: string; status: ArticleStatus | RevisionStatus }
  | { ok: false; problem: SaveDraftProblem; message: string; field?: DraftProblem["field"] };

const MESSAGES: Record<Exclude<SaveDraftProblem, "invalid">, string> = {
  not_found: "This draft doesn't exist any more, or isn't yours.",
  not_editable: "This article has been submitted, so it can't be edited here right now.",
  conflict:
    "This draft was changed somewhere else (another tab or device). Reload to get the latest version; copy anything you want to keep first.",
};

export const failure = (problem: Exclude<SaveDraftProblem, "invalid">): SaveDraftResult => ({
  ok: false,
  problem,
  message: MESSAGES[problem],
});

export const invalid = (problem: DraftProblem): SaveDraftResult => ({
  ok: false,
  problem: "invalid",
  message: problem.message,
  field: problem.field,
});

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002"
  );
}

/**
 * The slug for `title` that none of the author's other articles use: `base`, else `base-2`,
 * `base-3`... Two saves racing for the same slug are caught by the unique index; the caller
 * retries with a random suffix.
 */
export async function uniqueSlug(
  db: PrismaClient,
  authorId: string,
  title: string,
  excludeId: string | null,
): Promise<string> {
  const base = slugify(title);
  const taken = new Set(
    (
      await db.article.findMany({
        where: {
          authorId,
          slug: { startsWith: base },
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { slug: true },
      })
    ).map((article) => article.slug),
  );
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 8);
}

/**
 * Creates or updates one of `authorId`'s drafts. Checks every field again (topic exists, tags
 * exist, cover is the author's own confirmed upload), then writes the article and its tags in
 * one transaction. Only drafts and articles with changes requested can be saved.
 */
export async function saveDraft(
  deps: DraftDeps,
  authorId: string,
  input: SaveDraftInput,
): Promise<SaveDraftResult> {
  const { db } = deps;
  const now = deps.now?.() ?? new Date();

  // Tags and proposals in the input that exist. One query covers "exists" and the ids we need.
  const fieldsIn = input.fields as { tags?: unknown; proposedTags?: unknown } | null;
  const wanted = [fieldsIn?.tags, fieldsIn?.proposedTags]
    .flatMap((list) => (Array.isArray(list) ? list.slice(0, MAX_TAGS + 1) : []))
    .filter((tag): tag is string => typeof tag === "string")
    .map(normalizeTag);
  const tagRows =
    wanted.length > 0
      ? await db.tag.findMany({ where: { slug: { in: wanted } }, select: { id: true, slug: true } })
      : [];
  const validated = validateDraft(input.fields, {
    knownTags: new Set(tagRows.map((tag) => tag.slug)),
  });
  if (!validated.ok) return invalid(validated.problem);
  const fields = validated.fields;
  const tagIds = fields.tags.map((slug) => tagRows.find((tag) => tag.slug === slug)!.id);

  const existing = input.id
    ? await db.article.findFirst({
        where: { id: input.id, authorId },
        select: {
          id: true,
          status: true,
          updatedAt: true,
          coverUrl: true,
          title: true,
          slug: true,
          proposedTags: true,
          topicId: true,
        },
      })
    : null;
  if (input.id && !existing) return failure("not_found");
  if (existing && !isEditableStatus(existing.status)) return failure("not_editable");
  if (existing && existing.updatedAt.toISOString() !== input.expectedUpdatedAt) {
    return failure("conflict");
  }

  // Only new proposals count, so autosaving a draft that already has some is free.
  if (deps.limitProposals && fields.proposedTags.some((t) => !existing?.proposedTags.includes(t))) {
    const limited = await deps.limitProposals();
    if (limited) return invalid({ field: "tags", message: limited });
  }

  // A topic the draft already has stays, so hiding a track never blocks its drafts' autosave.
  if (fields.topicId && fields.topicId !== existing?.topicId) {
    const topic = await db.topic.findFirst({
      where: { id: fields.topicId, track: { publishedAt: { not: null } } },
      select: { id: true },
    });
    if (!topic) return invalid({ field: "topicId", message: "That topic doesn't exist any more." });
  }

  // A cover must be the author's own confirmed upload. An unchanged cover was checked when set.
  if (fields.coverUrl && fields.coverUrl !== existing?.coverUrl) {
    const asset = deps.media
      ? await findUsableMedia({ db, config: deps.media }, authorId, fields.coverUrl)
      : null;
    if (!asset) {
      return invalid({
        field: "coverUrl",
        message: "That cover image isn't available. Upload it again.",
      });
    }
  }

  const data = {
    title: fields.title,
    bodyMarkdown: fields.bodyMarkdown,
    coverUrl: fields.coverUrl,
    topicId: fields.topicId,
    proposedTags: fields.proposedTags,
    updatedAt: now,
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    // Drafts have never been public, so their slug follows the title until first publish.
    let slug = existing?.slug;
    if (!existing || existing.title !== fields.title) {
      slug = await uniqueSlug(db, authorId, fields.title, existing?.id ?? null);
      if (attempt > 0) slug = `${slug.slice(0, 70)}-${randomSuffix()}`;
    }
    try {
      const saved = await db.$transaction(async (tx) => {
        let id: string;
        let status: ArticleStatus;
        if (existing) {
          // Compare-and-set on updatedAt: a save from another tab in between makes this a no-op.
          const updated = await tx.article.updateMany({
            where: {
              id: existing.id,
              authorId,
              status: { in: [...EDITABLE_STATUSES] },
              updatedAt: existing.updatedAt,
            },
            data: { ...data, slug },
          });
          if (updated.count === 0) return null;
          id = existing.id;
          status = existing.status;
        } else {
          const created = await tx.article.create({
            data: { ...data, slug: slug!, authorId, status: "DRAFT", createdAt: now },
            select: { id: true, status: true },
          });
          id = created.id;
          status = created.status;
        }
        await tx.articleTag.deleteMany({ where: { articleId: id, tagId: { notIn: tagIds } } });
        if (tagIds.length > 0) {
          await tx.articleTag.createMany({
            data: tagIds.map((tagId) => ({ articleId: id, tagId })),
            skipDuplicates: true,
          });
        }
        return { id, status };
      });
      if (!saved) return failure("conflict");
      return { ok: true, id: saved.id, status: saved.status, updatedAt: now.toISOString() };
    } catch (error) {
      if (isUniqueViolation(error) && attempt < 2) continue;
      throw error;
    }
  }
  throw new Error("unreachable");
}

export type EditorArticle = DraftFields & {
  id: string;
  status: ArticleStatus;
  /**
   * The version the editor starts from, for compare-and-set saves: the article's `updatedAt`,
   * or for a published article its open revision's (null when there is none yet).
   */
  updatedAt: string | null;
  /** Published articles only: the open edit, if there is one. */
  revision: { id: string; status: RevisionStatus } | null;
  /** The latest reviewer note on what is being edited (the article, or its open revision). */
  latestNote: ReviewNoteView | null;
};

const noteSelect = { decision: true, note: true, createdAt: true } as const;

const noteView = (note: { decision: ReviewDecision; note: string | null; createdAt: Date }) => ({
  decision: note.decision,
  note: note.note,
  createdAt: note.createdAt.toISOString(),
});

/**
 * One of `authorId`'s articles, shaped for the editor, or null if there is no such article.
 * For a published article, the title and body come from its open revision when it has one.
 */
export async function loadArticleForEditor(
  db: PrismaClient,
  authorId: string,
  id: string,
): Promise<EditorArticle | null> {
  const article = await db.article.findFirst({
    where: { id, authorId },
    select: {
      id: true,
      status: true,
      updatedAt: true,
      title: true,
      bodyMarkdown: true,
      coverUrl: true,
      topicId: true,
      proposedTags: true,
      tags: { select: { tag: { select: { slug: true } } } },
      revisions: {
        where: { status: { in: [...OPEN_REVISION_STATUSES] } },
        select: { id: true, status: true, title: true, bodyMarkdown: true, updatedAt: true },
        take: 1,
      },
    },
  });
  if (!article) return null;

  const revision = article.status === "PUBLISHED" ? (article.revisions[0] ?? null) : null;
  const latestNote = await db.reviewNote.findFirst({
    where: { articleId: article.id, revisionId: revision ? revision.id : null },
    orderBy: { createdAt: "desc" },
    select: noteSelect,
  });

  return {
    id: article.id,
    status: article.status,
    updatedAt:
      article.status === "PUBLISHED"
        ? (revision?.updatedAt.toISOString() ?? null)
        : article.updatedAt.toISOString(),
    title: revision?.title ?? article.title,
    bodyMarkdown: revision?.bodyMarkdown ?? article.bodyMarkdown,
    coverUrl: article.coverUrl,
    topicId: article.topicId,
    tags: article.tags.map((t) => t.tag.slug).sort(),
    proposedTags: article.proposedTags,
    revision: revision ? { id: revision.id, status: revision.status } : null,
    latestNote: latestNote ? noteView(latestNote) : null,
  };
}

/** Topics grouped by track in track order, and every tag: the editor's pickers. */
export async function loadEditorOptions(
  db: PrismaClient,
): Promise<{ topics: TopicGroup[]; tags: TagOption[] }> {
  const [tracks, tags] = await Promise.all([
    db.track.findMany({
      where: { publishedAt: { not: null } },
      orderBy: { position: "asc" },
      select: {
        id: true,
        title: true,
        topics: { orderBy: { position: "asc" }, select: { id: true, title: true } },
      },
    }),
    db.tag.findMany({ orderBy: { slug: "asc" }, select: { slug: true, name: true } }),
  ]);
  return {
    topics: tracks
      .filter((track) => track.topics.length > 0)
      .map((track) => ({ id: track.id, track: track.title, topics: track.topics })),
    tags,
  };
}
