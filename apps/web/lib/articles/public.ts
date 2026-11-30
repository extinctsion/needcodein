import { cacheLife, cacheTag } from "next/cache";
import { FEATURED_AUTHOR_BADGE, getDb, type PrismaClient } from "@needcode/db";
import { renderMarkdown, type Heading } from "@needcode/markdown";
import { routes } from "@/lib/routes";
import { articleRenderOptions } from "./render";
import { excerpt } from "./excerpt";

// Public article pages: everything the page shows, cached ("use cache") until the admin app
// revalidates one of its tags through POST /api/revalidate. See docs/article-page.md.

/** Cache tags. The admin app revalidates these after it changes public content. */
export const articleTags = {
  /** The article itself: publish, archive, an approved revision, featuring. */
  article: (id: string) => `article:${id}`,
  /** An address, so a page cached as "not found" updates when an article is published there. */
  path: (username: string, slug: string) => `article-path:${username.toLowerCase()}/${slug}`,
  /** The author's name, avatar, bio and badges. */
  user: (id: string) => `user:${id}`,
  /** A topic's featured article and its "Other approaches" list. */
  topic: (id: string) => `topic:${id}`,
  /** A track's topics, for "Next in track" and the track page. */
  track: (id: string) => `track:${id}`,
  /** A track address, so a page cached as "not found" updates when a track or redirect appears. */
  trackPath: (slug: string) => `track-path:${slug}`,
  /** A topic address, for the same reason. */
  topicPath: (track: string, topic: string) => `topic-path:${track}/${topic}`,
  /** A series' title and parts (#38): every part's page shows them. */
  series: (id: string) => `series:${id}`,
  /** The home feed and its sidebar: any publish, archive, featuring or topic change. */
  feed: "feed",
} as const;

export type ArticleAuthor = {
  /** Null once the account is deleted: the article stays up as "Deleted user". */
  username: string | null;
  name: string;
  avatarUrl: string | null;
  bio: string | null;
  location: string | null;
  badges: { slug: string; name: string; count: number }[];
  isFeaturedAuthor: boolean;
};

export type ArticleCardData = {
  title: string;
  href: string;
  authorName: string;
  readingMinutes: number;
  reactions: number;
};

export type ArticlePage = {
  id: string;
  href: string;
  title: string;
  description: string;
  coverUrl: string | null;
  tags: string[];
  publishedAt: string;
  /** When the latest approved edit went live, if there was one. */
  revisedAt: string | null;
  html: string;
  hasMermaid: boolean;
  headings: Heading[];
  readingMinutes: number;
  author: ArticleAuthor;
  topic: {
    id: string;
    title: string;
    slug: string;
    track: { title: string; slug: string };
    /** This article is the topic's featured article. */
    featured: boolean;
  } | null;
  otherApproaches: ArticleCardData[];
  nextInTrack: { topicTitle: string; trackTitle: string; href: string } | null;
  /** The series this article is a part of (#38), with its published parts in order. */
  series: {
    title: string;
    parts: { title: string; href: string; current: boolean }[];
  } | null;
};

const articleHref = routes.article;

const DELETED_USER = "Deleted user";
const OTHER_APPROACHES_LIMIT = 6;

export function displayName(user: {
  name: string | null;
  username: string | null;
  deletedAt: Date | null;
}) {
  if (user.deletedAt) return DELETED_USER;
  return user.name || (user.username ? `@${user.username}` : DELETED_USER);
}

/**
 * A topic's published articles in the order admins set (`rankInTopic`), then newest. `card` is
 * null for articles whose author has no username: they have no address to link to.
 */
export async function topicArticles(
  db: PrismaClient,
  topicId: string,
  limit: number,
  excludeId?: string,
) {
  const rows = await db.article.findMany({
    where: { topicId, status: "PUBLISHED", ...(excludeId ? { id: { not: excludeId } } : {}) },
    orderBy: [{ rankInTopic: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }],
    take: limit,
    select: {
      id: true,
      title: true,
      slug: true,
      readingMinutes: true,
      author: { select: { username: true, name: true, deletedAt: true } },
      _count: { select: { reactions: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    card: row.author.username
      ? ({
          title: row.title,
          href: articleHref(row.author.username, row.slug),
          authorName: displayName(row.author),
          readingMinutes: row.readingMinutes,
          reactions: row._count.reactions,
        } satisfies ArticleCardData)
      : null,
  }));
}

/**
 * Everything the article page at /@username/slug shows, or null when there is no published
 * article there. Drafts, articles in review and archived articles are all null: to the public
 * they don't exist.
 */
export async function getArticlePage(username: string, slug: string): Promise<ArticlePage | null> {
  "use cache";
  cacheLife("days");
  cacheTag(articleTags.path(username, slug));
  return loadArticlePage(getDb(), username, slug);
}

/** The uncached query behind `getArticlePage`, for tests. Adds the article's own cache tags. */
export async function loadArticlePage(
  db: PrismaClient,
  username: string,
  slug: string,
  tag: (...tags: string[]) => void = cacheTag,
): Promise<ArticlePage | null> {
  const article = await db.article.findFirst({
    where: { slug, status: "PUBLISHED", author: { username: username.toLowerCase() } },
    select: {
      id: true,
      title: true,
      slug: true,
      coverUrl: true,
      bodyMarkdown: true,
      publishedAt: true,
      createdAt: true,
      tags: { select: { tag: { select: { slug: true } } }, orderBy: { tag: { slug: "asc" } } },
      revisions: {
        where: { status: "APPROVED" },
        orderBy: { reviewedAt: "desc" },
        take: 1,
        select: { reviewedAt: true },
      },
      author: {
        select: {
          id: true,
          username: true,
          name: true,
          avatarUrl: true,
          bio: true,
          location: true,
          deletedAt: true,
          badges: { select: { badge: { select: { slug: true, name: true } } } },
        },
      },
      series: {
        select: {
          id: true,
          title: true,
          articles: {
            where: { status: "PUBLISHED" },
            orderBy: { seriesPosition: "asc" },
            select: { id: true, title: true, slug: true },
          },
        },
      },
      topic: {
        select: {
          id: true,
          slug: true,
          title: true,
          position: true,
          featuredArticleId: true,
          track: { select: { id: true, slug: true, title: true, publishedAt: true } },
        },
      },
    },
  });
  if (!article) return null;
  tag(articleTags.article(article.id), articleTags.user(article.author.id));

  const { author, series } = article;
  // A topic in a hidden track isn't shown; `track:<id>` brings it back when the track is published.
  if (article.topic) tag(articleTags.track(article.topic.track.id));
  const topic = article.topic?.track.publishedAt ? article.topic : null;
  if (series) tag(articleTags.series(series.id));
  const deleted = author.deletedAt !== null;
  const badgeCounts = new Map<string, { slug: string; name: string; count: number }>();
  if (!deleted) {
    for (const { badge } of author.badges) {
      const entry = badgeCounts.get(badge.slug) ?? { ...badge, count: 0 };
      entry.count++;
      badgeCounts.set(badge.slug, entry);
    }
  }

  let otherApproaches: ArticleCardData[] = [];
  let nextInTrack: ArticlePage["nextInTrack"] = null;
  if (topic) {
    tag(articleTags.topic(topic.id), articleTags.track(topic.track.id));
    const [others, next] = await Promise.all([
      topicArticles(db, topic.id, OTHER_APPROACHES_LIMIT + 1, article.id),
      db.topic.findFirst({
        where: {
          trackId: topic.track.id,
          position: { gt: topic.position },
          featuredArticle: { status: "PUBLISHED" },
        },
        orderBy: { position: "asc" },
        select: {
          title: true,
          featuredArticle: { select: { slug: true, author: { select: { username: true } } } },
        },
      }),
    ]);
    // The featured article leads, then the order admins set.
    otherApproaches = others
      .sort(
        (a, b) =>
          Number(b.id === topic.featuredArticleId) - Number(a.id === topic.featuredArticleId),
      )
      .slice(0, OTHER_APPROACHES_LIMIT)
      .flatMap((other) => other.card ?? []);
    const nextAuthor = next?.featuredArticle?.author.username;
    if (next?.featuredArticle && nextAuthor) {
      nextInTrack = {
        topicTitle: next.title,
        trackTitle: topic.track.title,
        href: articleHref(nextAuthor, next.featuredArticle.slug),
      };
    }
  }

  // Rendered here, inside the cache, with the editor preview's options: the page always
  // matches what the author previewed. See docs/markdown.md.
  const rendered = await renderMarkdown(article.bodyMarkdown, articleRenderOptions());

  return {
    id: article.id,
    href: articleHref(author.username ?? username, article.slug),
    title: article.title,
    description: excerpt(article.bodyMarkdown),
    coverUrl: article.coverUrl,
    tags: article.tags.map((t) => t.tag.slug),
    publishedAt: (article.publishedAt ?? article.createdAt).toISOString(),
    revisedAt: article.revisions[0]?.reviewedAt?.toISOString() ?? null,
    html: rendered.html,
    hasMermaid: rendered.hasMermaid,
    headings: rendered.headings,
    readingMinutes: rendered.readingMinutes,
    author: {
      username: deleted ? null : author.username,
      name: displayName(author),
      avatarUrl: deleted ? null : author.avatarUrl,
      bio: deleted ? null : author.bio,
      location: deleted ? null : author.location,
      badges: [...badgeCounts.values()].sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name),
      ),
      isFeaturedAuthor: badgeCounts.has(FEATURED_AUTHOR_BADGE),
    },
    topic: topic
      ? {
          id: topic.id,
          title: topic.title,
          slug: topic.slug,
          track: { title: topic.track.title, slug: topic.track.slug },
          featured: topic.featuredArticleId === article.id,
        }
      : null,
    otherApproaches,
    nextInTrack,
    // A series of one isn't worth showing. Parts share the author, so they share the address.
    series:
      series && series.articles.length > 1 && author.username
        ? {
            title: series.title,
            parts: series.articles.map((part) => ({
              title: part.title,
              href: articleHref(author.username!, part.slug),
              current: part.id === article.id,
            })),
          }
        : null,
  };
}

/**
 * Addresses to prerender at build time: the most recently published articles. Returns [] when
 * the database can't be reached (CI builds have none); the page then falls back to rendering
 * each article on its first visit.
 */
export async function recentArticleParams(
  limit = 50,
): Promise<{ username: string; slug: string }[]> {
  try {
    const rows = await getDb().article.findMany({
      where: { status: "PUBLISHED", author: { username: { not: null } } },
      orderBy: { publishedAt: "desc" },
      take: limit,
      select: { slug: true, author: { select: { username: true } } },
    });
    return rows.map((row) => ({ username: row.author.username!, slug: row.slug }));
  } catch (error) {
    console.warn(
      "Not prerendering articles: the database isn't reachable.",
      (error as Error).message,
    );
    return [];
  }
}
