import type { PrismaClient } from "@needcode/db";

// Like, Insightful and Save on a published article. The page itself is cached, so counts and
// "did I react" are loaded by the browser from GET /api/articles/:id/reactions. See
// docs/article-page.md#reactions.

export const REACTION_KINDS = ["LIKE", "INSIGHTFUL", "SAVE"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export type ReactionState = {
  counts: Record<ReactionKind, number>;
  /** What the signed-in reader has turned on; all false when signed out. */
  mine: Record<ReactionKind, boolean>;
};

export type ReactionsDb = Pick<PrismaClient, "article" | "reaction" | "bookmark">;

export function isReactionKind(value: unknown): value is ReactionKind {
  return typeof value === "string" && (REACTION_KINDS as readonly string[]).includes(value);
}

/** Counts and the reader's own reactions, or null when the article isn't published. */
export async function getReactionState(
  db: ReactionsDb,
  articleId: string,
  userId: string | null,
): Promise<ReactionState | null> {
  const article = await db.article.findFirst({
    where: { id: articleId, status: "PUBLISHED" },
    select: { id: true },
  });
  if (!article) return null;

  const [grouped, saves, myReactions, mySave] = await Promise.all([
    db.reaction.groupBy({ by: ["type"], where: { articleId }, _count: { _all: true } }),
    db.bookmark.count({ where: { articleId } }),
    userId
      ? db.reaction.findMany({ where: { articleId, userId }, select: { type: true } })
      : Promise.resolve([]),
    userId
      ? db.bookmark.findUnique({ where: { userId_articleId: { userId, articleId } } })
      : Promise.resolve(null),
  ]);

  const count = (type: "LIKE" | "INSIGHTFUL") =>
    grouped.find((row) => row.type === type)?._count._all ?? 0;
  const has = (type: "LIKE" | "INSIGHTFUL") => myReactions.some((row) => row.type === type);
  return {
    counts: { LIKE: count("LIKE"), INSIGHTFUL: count("INSIGHTFUL"), SAVE: saves },
    mine: { LIKE: has("LIKE"), INSIGHTFUL: has("INSIGHTFUL"), SAVE: !!mySave },
  };
}

/**
 * Turns one reaction on or off. It sets a state rather than toggling, so a retried or
 * repeated request can't flip it the wrong way, and both directions are idempotent.
 * Returns the fresh state, or null when the article isn't published.
 */
export async function setReaction(
  db: ReactionsDb,
  userId: string,
  articleId: string,
  kind: ReactionKind,
  on: boolean,
): Promise<ReactionState | null> {
  const article = await db.article.findFirst({
    where: { id: articleId, status: "PUBLISHED" },
    select: { id: true },
  });
  if (!article) return null;

  // createMany + skipDuplicates is INSERT ... ON CONFLICT DO NOTHING: safe when two tabs race.
  if (kind === "SAVE") {
    if (on) await db.bookmark.createMany({ data: [{ userId, articleId }], skipDuplicates: true });
    else await db.bookmark.deleteMany({ where: { userId, articleId } });
  } else if (on) {
    await db.reaction.createMany({
      data: [{ userId, articleId, type: kind }],
      skipDuplicates: true,
    });
  } else {
    await db.reaction.deleteMany({ where: { userId, articleId, type: kind } });
  }
  return getReactionState(db, articleId, userId);
}
