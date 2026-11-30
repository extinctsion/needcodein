import type { PrismaClient } from "@needcode/db";

// Series (#38): an author groups their own published articles into ordered parts. Managed from
// Dashboard › Series; shown on each part's article page. Every function takes the signed-in
// author's id and only touches that author's series and articles. See docs/series.md.

export const SERIES_TITLE_MAX_LENGTH = 100;

export class SeriesError extends Error {
  override name = "SeriesError";
}

/** What changed, so the caller can refresh the cached article pages. */
export type SeriesChange = { seriesId: string; articleIds: string[] };

export function parseSeriesTitle(raw: unknown): string {
  const title = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!title) throw new SeriesError("Give the series a title.");
  if (title.length > SERIES_TITLE_MAX_LENGTH)
    throw new SeriesError(`Keep the title under ${SERIES_TITLE_MAX_LENGTH} characters.`);
  return title;
}

async function ownSeries(db: PrismaClient, authorId: string, seriesId: string) {
  const series = await db.series.findFirst({
    where: { id: seriesId, authorId },
    select: { id: true },
  });
  if (!series) throw new SeriesError("That series doesn't exist any more.");
  return series;
}

/** The author's series with their parts, and the published articles not in a series yet. */
export async function loadMySeries(db: PrismaClient, authorId: string) {
  const [series, available] = await Promise.all([
    db.series.findMany({
      where: { authorId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        title: true,
        articles: {
          orderBy: { seriesPosition: "asc" },
          select: { id: true, title: true, status: true },
        },
      },
    }),
    db.article.findMany({
      where: { authorId, status: "PUBLISHED", seriesId: null },
      orderBy: { publishedAt: "desc" },
      select: { id: true, title: true },
    }),
  ]);
  return { series, available };
}

export async function createSeries(db: PrismaClient, authorId: string, rawTitle: unknown) {
  const title = parseSeriesTitle(rawTitle);
  const { id } = await db.series.create({ data: { authorId, title }, select: { id: true } });
  return { seriesId: id, articleIds: [] } satisfies SeriesChange;
}

export async function renameSeries(
  db: PrismaClient,
  authorId: string,
  seriesId: string,
  rawTitle: unknown,
): Promise<SeriesChange> {
  const title = parseSeriesTitle(rawTitle);
  await ownSeries(db, authorId, seriesId);
  await db.series.update({ where: { id: seriesId }, data: { title } });
  return { seriesId, articleIds: [] };
}

/** Deletes the series. Its articles stay published, just no longer grouped. */
export async function deleteSeries(
  db: PrismaClient,
  authorId: string,
  seriesId: string,
): Promise<SeriesChange> {
  await ownSeries(db, authorId, seriesId);
  await db.$transaction([
    db.article.updateMany({ where: { seriesId }, data: { seriesId: null, seriesPosition: null } }),
    db.series.delete({ where: { id: seriesId } }),
  ]);
  return { seriesId, articleIds: [] };
}

/** Adds one of the author's published articles as the last part. */
export async function addToSeries(
  db: PrismaClient,
  authorId: string,
  seriesId: string,
  articleId: string,
): Promise<SeriesChange> {
  await ownSeries(db, authorId, seriesId);
  return db.$transaction(async (tx) => {
    const last = await tx.article.aggregate({
      where: { seriesId },
      _max: { seriesPosition: true },
    });
    // Only the author's own published article that isn't in a series already.
    const { count } = await tx.article.updateMany({
      where: { id: articleId, authorId, status: "PUBLISHED", seriesId: null },
      data: { seriesId, seriesPosition: (last._max.seriesPosition ?? -1) + 1 },
    });
    if (count === 0) throw new SeriesError("Pick one of your published articles not in a series.");
    return { seriesId, articleIds: [articleId] };
  });
}

export async function removeFromSeries(
  db: PrismaClient,
  authorId: string,
  articleId: string,
): Promise<SeriesChange> {
  const article = await db.article.findFirst({
    where: { id: articleId, authorId, seriesId: { not: null } },
    select: { seriesId: true },
  });
  if (!article?.seriesId) throw new SeriesError("That article isn't in a series.");
  await db.article.update({
    where: { id: articleId },
    data: { seriesId: null, seriesPosition: null },
  });
  return { seriesId: article.seriesId, articleIds: [articleId] };
}

/** Swaps a part with the one before (-1) or after (1) it. At either end it does nothing. */
export async function moveInSeries(
  db: PrismaClient,
  authorId: string,
  articleId: string,
  direction: -1 | 1,
): Promise<SeriesChange> {
  return db.$transaction(async (tx) => {
    const article = await tx.article.findFirst({
      where: { id: articleId, authorId, seriesId: { not: null } },
      select: { seriesId: true, seriesPosition: true },
    });
    if (!article?.seriesId || article.seriesPosition === null)
      throw new SeriesError("That article isn't in a series.");
    const { seriesId, seriesPosition } = article;
    const neighbour = await tx.article.findFirst({
      where: {
        seriesId,
        seriesPosition: direction < 0 ? { lt: seriesPosition } : { gt: seriesPosition },
      },
      orderBy: { seriesPosition: direction < 0 ? "desc" : "asc" },
      select: { id: true, seriesPosition: true },
    });
    if (!neighbour) return { seriesId, articleIds: [] };
    await tx.article.update({
      where: { id: articleId },
      data: { seriesPosition: neighbour.seriesPosition },
    });
    await tx.article.update({ where: { id: neighbour.id }, data: { seriesPosition } });
    return { seriesId, articleIds: [] };
  });
}
