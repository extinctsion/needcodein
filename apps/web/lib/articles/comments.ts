import { createNotification, type PrismaClient } from "@needcode/db";
import { renderCommentMarkdown } from "@needcode/markdown";
import { displayName } from "@/lib/articles/public";
import { siteUrl } from "@/lib/site";
import { COMMENT_MAX_LENGTH } from "./comment-limits";

// Threaded comments with one level of replies (PRD §5.6, issue #24). The article page is cached,
// so the browser loads them from GET /api/articles/:id/comments. Every change answers with the
// fresh thread, so the client only ever replaces its copy. See docs/article-page.md#comments.

export { COMMENT_MAX_LENGTH };

export type CommentView = {
  id: string;
  parentId: string | null;
  /** `deleted`/`hidden` comments are kept only as placeholders: no author, no body. */
  state: "visible" | "hidden" | "deleted";
  author: { name: string; username: string | null; avatarUrl: string | null } | null;
  /** Sanitized by `renderCommentMarkdown()`; null unless visible. */
  html: string | null;
  /** The Markdown source, only on the reader's own visible comments (for editing). */
  body: string | null;
  createdAt: string;
  editedAt: string | null;
  likes: number;
  liked: boolean;
  mine: boolean;
  replies: CommentView[];
};

export type CommentThread = { comments: CommentView[]; count: number };

export type CommentProblem =
  "not_found" | "empty" | "too_long" | "bad_parent" | "not_yours" | "not_editable";

export type CommentsDb = Pick<PrismaClient, "article" | "comment" | "commentLike" | "notification">;

const publishedArticle = (db: CommentsDb, articleId: string) =>
  db.article.findFirst({ where: { id: articleId, status: "PUBLISHED" }, select: { id: true } });

/** The article's comments, oldest first, replies under their parent. Null unless published. */
export async function getCommentThread(
  db: CommentsDb,
  articleId: string,
  viewerId: string | null,
): Promise<CommentThread | null> {
  if (!(await publishedArticle(db, articleId))) return null;

  // shortcut: loads the whole thread at once; add paging if articles reach thousands of comments.
  const rows = await db.comment.findMany({
    where: { articleId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: {
      author: { select: { name: true, username: true, avatarUrl: true, deletedAt: true } },
      _count: { select: { likes: true } },
      likes: viewerId ? { where: { userId: viewerId }, select: { userId: true } } : false,
    },
  });
  const siteOrigin = siteUrl().origin;

  const views = rows.map((row): CommentView => {
    const state = row.deletedAt ? "deleted" : row.hiddenAt ? "hidden" : "visible";
    const visible = state === "visible";
    const mine = viewerId !== null && row.authorId === viewerId;
    return {
      id: row.id,
      parentId: row.parentId,
      state,
      author: visible
        ? {
            name: displayName(row.author),
            username: row.author.deletedAt ? null : row.author.username,
            avatarUrl: row.author.deletedAt ? null : row.author.avatarUrl,
          }
        : null,
      html: visible ? renderCommentMarkdown(row.body, { siteOrigin }) : null,
      body: visible && mine ? row.body : null,
      createdAt: row.createdAt.toISOString(),
      editedAt: visible ? (row.editedAt?.toISOString() ?? null) : null,
      likes: visible ? row._count.likes : 0,
      liked: visible && (row.likes?.length ?? 0) > 0,
      mine,
      replies: [],
    };
  });

  const byId = new Map(views.map((view) => [view.id, view]));
  const top: CommentView[] = [];
  for (const view of views) {
    const parent = view.parentId ? byId.get(view.parentId) : undefined;
    if (parent) parent.replies.push(view);
    else top.push(view);
  }
  // Deleted comments vanish, unless they still have replies to hold together.
  const kept = (view: CommentView) => view.state !== "deleted" || view.replies.length > 0;
  for (const view of top) view.replies = view.replies.filter(kept);
  const comments = top.filter(kept);

  return { comments, count: views.filter((view) => view.state === "visible").length };
}

function checkBody(body: string): CommentProblem | null {
  if (!body.trim()) return "empty";
  if (body.length > COMMENT_MAX_LENGTH) return "too_long";
  return null;
}

/** Posts a comment, or a reply when `parentId` is a visible top-level comment on the same article. */
export async function createComment(
  db: CommentsDb,
  userId: string,
  articleId: string,
  input: { body: string; parentId?: string | null },
): Promise<CommentProblem | null> {
  const article = await db.article.findFirst({
    where: { id: articleId, status: "PUBLISHED" },
    select: { title: true, authorId: true },
  });
  if (!article) return "not_found";
  const problem = checkBody(input.body);
  if (problem) return problem;
  let parentAuthorId: string | null = null;
  if (input.parentId) {
    const parent = await db.comment.findFirst({
      where: { id: input.parentId, articleId, parentId: null, deletedAt: null, hiddenAt: null },
      select: { authorId: true },
    });
    if (!parent) return "bad_parent";
    parentAuthorId = parent.authorId;
  }
  const comment = await db.comment.create({
    data: {
      articleId,
      authorId: userId,
      parentId: input.parentId || null,
      body: input.body.trim(),
    },
    select: { id: true },
  });

  // One notification per person: a reply to the article author's own comment is a reply.
  const payload = {
    articleId,
    articleTitle: article.title,
    commentId: comment.id,
    actorId: userId,
  };
  if (parentAuthorId) {
    await createNotification(db, {
      userId: parentAuthorId,
      type: "COMMENT_REPLY",
      payload,
      actorId: userId,
    });
  }
  if (article.authorId !== parentAuthorId) {
    await createNotification(db, {
      userId: article.authorId,
      type: "ARTICLE_COMMENT",
      payload,
      actorId: userId,
    });
  }
  return null;
}

/** The comment if it is on a published article; with the problem otherwise. */
async function ownComment(db: CommentsDb, userId: string, commentId: string) {
  const comment = await db.comment.findFirst({
    where: { id: commentId, article: { status: "PUBLISHED" } },
    select: { id: true, articleId: true, authorId: true, deletedAt: true, hiddenAt: true },
  });
  if (!comment) return { problem: "not_found" as const };
  if (comment.authorId !== userId) return { problem: "not_yours" as const, comment };
  if (comment.deletedAt || comment.hiddenAt) return { problem: "not_editable" as const, comment };
  return { comment };
}

/** Edits the reader's own visible comment. Returns its article ID, or the problem. */
export async function editComment(
  db: CommentsDb,
  userId: string,
  commentId: string,
  body: string,
): Promise<{ articleId: string } | { problem: CommentProblem }> {
  const found = await ownComment(db, userId, commentId);
  if (found.problem) return { problem: found.problem };
  const problem = checkBody(body);
  if (problem) return { problem };
  await db.comment.update({
    where: { id: commentId },
    data: { body: body.trim(), editedAt: new Date() },
  });
  return { articleId: found.comment.articleId };
}

/**
 * Deletes the reader's own comment. Soft delete: the row stays so replies keep their parent, and
 * the thread shows "deleted" in its place. Repeating it is harmless.
 */
export async function deleteComment(
  db: CommentsDb,
  userId: string,
  commentId: string,
): Promise<{ articleId: string } | { problem: CommentProblem }> {
  const found = await ownComment(db, userId, commentId);
  if (found.problem === "not_found" || found.problem === "not_yours") {
    return { problem: found.problem };
  }
  const { comment } = found;
  if (!comment.deletedAt) {
    await db.comment.update({ where: { id: commentId }, data: { deletedAt: new Date() } });
  }
  return { articleId: comment.articleId };
}

/** Likes or unlikes a visible comment (sets a state, so repeats are harmless). */
export async function setCommentLike(
  db: CommentsDb,
  userId: string,
  commentId: string,
  on: boolean,
): Promise<{ articleId: string } | { problem: CommentProblem }> {
  const comment = await db.comment.findFirst({
    where: { id: commentId, deletedAt: null, hiddenAt: null, article: { status: "PUBLISHED" } },
    select: { articleId: true },
  });
  if (!comment) return { problem: "not_found" };
  if (on) {
    await db.commentLike.createMany({ data: [{ userId, commentId }], skipDuplicates: true });
  } else {
    await db.commentLike.deleteMany({ where: { userId, commentId } });
  }
  return { articleId: comment.articleId };
}

/** How each problem is answered over HTTP. */
export const COMMENT_PROBLEMS: Record<CommentProblem, { status: number; message: string }> = {
  not_found: { status: 404, message: "That article or comment isn't available." },
  empty: { status: 400, message: "Write something first." },
  too_long: { status: 400, message: `Keep comments under ${COMMENT_MAX_LENGTH} characters.` },
  bad_parent: { status: 400, message: "You can't reply to that comment." },
  not_yours: { status: 403, message: "You can only change your own comments." },
  not_editable: { status: 409, message: "This comment can't be edited any more." },
};

export function commentProblemResponse(problem: CommentProblem): Response {
  const { status, message } = COMMENT_PROBLEMS[problem];
  return Response.json(
    { error: problem, message },
    { status, headers: { "cache-control": "no-store" } },
  );
}
