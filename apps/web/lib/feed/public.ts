import { cacheLife, cacheTag } from "next/cache";
import { getDb, Prisma, type PrismaClient } from "@needcode/db";
import { articleTags, displayName } from "@/lib/articles/public";
import { excerpt } from "@/lib/articles/excerpt";
import { routes } from "@/lib/routes";
import { PAGE_SIZE, parseFeedQuery, type FeedQuery } from "./query";

// The home feed and its sidebar. Cached for minutes under the `feed` tag: the admin app can
// refresh it at once through POST /api/revalidate, and otherwise new articles and reaction counts
// show within a few minutes. See docs/feed.md.

export type FeedArticle = {
  id: string;
  title: string;
  href: string;
  author: { name: string; username: string | null; avatarUrl: string | null };
  publishedAt: string;
  readingMinutes: number;
  tags: string[];
  reactions: number;
  comments: number;
};

export type FeaturedArticle = FeedArticle & {
  description: string;
  coverUrl: string | null;
  topic: { title: string; href: string; trackTitle: string };
};

export type Feed = {
  /** The newest featured article, shown above the list on the Relevant sort. */
  featured: FeaturedArticle | null;
  articles: FeedArticle[];
  hasMore: boolean;
};

export type FeedSidebar = {
  tracks: { title: string; href: string; topics: string[] }[];
  /** "Can you write it better?": topics without a featured article, or flagged by admins. */
  wanted: { title: string; writeHref: string }[];
  /** Most used tags, for the filter chips. */
  filterTags: { slug: string; name: string }[];
  /** Most used in the last 30 days, then overall. */
  trendingTags: string[];
};

const TRACK_PREVIEW_TOPICS = 3;
const WANTED_LIMIT = 3;
const FILTER_TAG_LIMIT = 8;
const TRENDING_LIMIT = 8;

/** Relevant: reactions decayed by age in days, like Hacker News. Tune `1.5` to favour recency. */
const REACTIONS = Prisma.sql`(SELECT count(*) FROM "Reaction" r WHERE r."articleId" = a.id)`;
const ORDER = {
  relevant: Prisma.sql`(${REACTIONS} + 1) / power(extract(epoch FROM now() - a."publishedAt") / 86400 + 2, 1.5) DESC`,
  latest: Prisma.sql`a."publishedAt" DESC`,
  top: Prisma.sql`${REACTIONS} DESC`,
  following: Prisma.sql`a."publishedAt" DESC`,
};
const PERIOD_DAYS = { week: 7, month: 30, all: null } as const;

export async function getFeed(query: FeedQuery): Promise<Feed> {
  "use cache";
  cacheLife("minutes");
  cacheTag(articleTags.feed);
  return loadFeed(getDb(), query);
}

export async function getFeedSidebar(): Promise<FeedSidebar> {
  "use cache";
  cacheLife("hours");
  cacheTag(articleTags.feed);
  return loadFeedSidebar(getDb());
}

/**
 * The default first page and sidebar, for the page shell's <noscript> copy. Null when a build
 * can't reach the database (CI): an error thrown out of a cached function fails the build even
 * if the caller catches it. At runtime errors are thrown as usual.
 */
export async function getFeedShell(): Promise<{ feed: Feed; sidebar: FeedSidebar } | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(articleTags.feed);
  try {
    const db = getDb(); // inside the try: it throws when DATABASE_URL isn't set
    const [feed, sidebar] = await Promise.all([
      loadFeed(db, parseFeedQuery({})),
      loadFeedSidebar(db),
    ]);
    return { feed, sidebar };
  } catch (error) {
    if (process.env.NEXT_PHASE !== "phase-production-build") throw error;
    console.warn("Feed shell without articles: the database isn't reachable.");
    return null;
  }
}

export const cardSelect = {
  id: true,
  title: true,
  slug: true,
  publishedAt: true,
  createdAt: true,
  readingMinutes: true,
  author: { select: { username: true, name: true, avatarUrl: true, deletedAt: true } },
  tags: { select: { tag: { select: { slug: true } } }, orderBy: { tag: { slug: "asc" } } },
  _count: {
    select: { reactions: true, comments: { where: { hiddenAt: null, deletedAt: null } } },
  },
} satisfies Prisma.ArticleSelect;

export function toCard(row: Prisma.ArticleGetPayload<{ select: typeof cardSelect }>): FeedArticle {
  const deleted = row.author.deletedAt !== null;
  return {
    id: row.id,
    title: row.title,
    // Only rows whose author has a username are loaded, so there is always an address.
    href: routes.article(row.author.username!, row.slug),
    author: {
      name: displayName(row.author),
      username: deleted ? null : row.author.username,
      avatarUrl: deleted ? null : row.author.avatarUrl,
    },
    publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
    readingMinutes: row.readingMinutes,
    tags: row.tags.map((t) => t.tag.slug),
    reactions: row._count.reactions,
    comments: row._count.comments,
  };
}

/**
 * The uncached query behind `getFeed`, for tests. The Following sort calls it directly with the
 * reader's id: articles by people they follow or with a tag they follow, newest first.
 */
export async function loadFeed(
  db: PrismaClient,
  query: FeedQuery,
  viewerId: string | null = null,
): Promise<Feed> {
  if (query.sort === "following" && !viewerId)
    return { featured: null, articles: [], hasMore: false };
  const visible = {
    status: "PUBLISHED",
    author: { username: { not: null } },
    ...(query.tag ? { tags: { some: { tag: { slug: query.tag } } } } : {}),
  } satisfies Prisma.ArticleWhereInput;

  const featuredRow =
    query.sort === "relevant"
      ? await db.article.findFirst({
          where: { ...visible, featuredIn: { is: { track: { publishedAt: { not: null } } } } },
          orderBy: { publishedAt: "desc" },
          select: {
            ...cardSelect,
            coverUrl: true,
            bodyMarkdown: true,
            featuredIn: {
              select: { slug: true, title: true, track: { select: { slug: true, title: true } } },
            },
          },
        })
      : null;

  const days = query.sort === "top" ? PERIOD_DAYS[query.period] : null;
  const limit = query.page * PAGE_SIZE;
  // Ranked in SQL, since Prisma can't order by a computed score; the cards are loaded below.
  const ranked = await db.$queryRaw<{ id: string }[]>`
    SELECT a.id FROM "Article" a
    JOIN "User" u ON u.id = a."authorId"
    WHERE a.status = 'PUBLISHED' AND u.username IS NOT NULL
    ${query.tag ? Prisma.sql`AND EXISTS (SELECT 1 FROM "ArticleTag" at JOIN "Tag" t ON t.id = at."tagId" WHERE at."articleId" = a.id AND t.slug = ${query.tag})` : Prisma.empty}
    ${query.sort === "following" ? Prisma.sql`AND (a."authorId" IN (SELECT "followingId" FROM "Follow" WHERE "followerId" = ${viewerId}) OR EXISTS (SELECT 1 FROM "ArticleTag" at JOIN "TagFollow" tf ON tf."tagId" = at."tagId" WHERE at."articleId" = a.id AND tf."userId" = ${viewerId}))` : Prisma.empty}
    ${days ? Prisma.sql`AND a."publishedAt" >= now() - make_interval(days => ${days}::int)` : Prisma.empty}
    ${featuredRow ? Prisma.sql`AND a.id <> ${featuredRow.id}` : Prisma.empty}
    ORDER BY ${ORDER[query.sort]}, a."publishedAt" DESC, a.id
    LIMIT ${limit + 1}`;

  const ids = ranked.slice(0, limit).map((row) => row.id);
  const rows = await db.article.findMany({ where: { id: { in: ids } }, select: cardSelect });
  const byId = new Map(rows.map((row) => [row.id, toCard(row)]));

  let featured: FeaturedArticle | null = null;
  if (featuredRow?.featuredIn) {
    const topic = featuredRow.featuredIn;
    featured = {
      ...toCard(featuredRow),
      description: excerpt(featuredRow.bodyMarkdown),
      coverUrl: featuredRow.coverUrl,
      topic: {
        title: topic.title,
        href: routes.topic(topic.track.slug, topic.slug),
        trackTitle: topic.track.title,
      },
    };
  }

  return {
    featured,
    articles: ids.flatMap((id) => byId.get(id) ?? []),
    hasMore: ranked.length > limit,
  };
}

/** The uncached query behind `getFeedSidebar`, for tests. */
export async function loadFeedSidebar(db: PrismaClient): Promise<FeedSidebar> {
  const [tracks, wanted, tagCounts] = await Promise.all([
    db.track.findMany({
      where: { publishedAt: { not: null } },
      orderBy: { position: "asc" },
      select: {
        slug: true,
        title: true,
        topics: {
          orderBy: { position: "asc" },
          take: TRACK_PREVIEW_TOPICS,
          select: { title: true },
        },
      },
    }),
    db.topic.findMany({
      where: {
        track: { publishedAt: { not: null } },
        OR: [{ featuredArticleId: null }, { needsBetterArticle: true }],
      },
      orderBy: [
        { needsBetterArticle: "desc" },
        { track: { position: "asc" } },
        { position: "asc" },
      ],
      take: WANTED_LIMIT,
      select: { id: true, title: true },
    }),
    // shortcut: counts every tag in one query, fine for hundreds of tags; add a LIMIT per list
    // if the tag table grows into the thousands.
    db.$queryRaw<{ slug: string; name: string; total: bigint; recent: bigint }[]>`
      SELECT t.slug, t.name, count(*) AS total,
        count(*) FILTER (WHERE a."publishedAt" >= now() - interval '30 days') AS recent
      FROM "Tag" t
      JOIN "ArticleTag" at ON at."tagId" = t.id
      JOIN "Article" a ON a.id = at."articleId" AND a.status = 'PUBLISHED'
      GROUP BY t.id
      ORDER BY total DESC, t.slug`,
  ]);

  const trending = [...tagCounts].sort(
    (a, b) =>
      Number(b.recent - a.recent) || Number(b.total - a.total) || a.slug.localeCompare(b.slug),
  );
  return {
    tracks: tracks.map((track) => ({
      title: track.title,
      href: routes.track(track.slug),
      topics: track.topics.map((topic) => topic.title),
    })),
    wanted: wanted.map((topic) => ({
      title: topic.title,
      writeHref: `${routes.write}?topic=${encodeURIComponent(topic.id)}`,
    })),
    filterTags: tagCounts.slice(0, FILTER_TAG_LIMIT).map(({ slug, name }) => ({ slug, name })),
    trendingTags: trending.slice(0, TRENDING_LIMIT).map((tag) => tag.slug),
  };
}
