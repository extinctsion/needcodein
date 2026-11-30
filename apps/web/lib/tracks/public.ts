import { cacheLife, cacheTag } from "next/cache";
import { getDb, type PrismaClient } from "@needcode/db";
import {
  articleTags,
  displayName,
  topicArticles,
  type ArticleCardData,
} from "@/lib/articles/public";
import { routes } from "@/lib/routes";

// Public track and topic pages: /<track> and /<track>/<topic>. Cached like article pages, until
// the admin app revalidates a tag through POST /api/revalidate. Renamed slugs are redirected by
// proxy.ts from `Redirect` rows, before these pages run. See docs/tracks.md.

export type TrackPage = {
  id: string;
  title: string;
  description: string | null;
  topics: {
    title: string;
    summary: string | null;
    href: string;
    /** The topic's featured article, or null when it has none yet. */
    featured: { title: string; authorName: string; readingMinutes: number } | null;
  }[];
};

export type TopicPage = {
  id: string;
  title: string;
  summary: string | null;
  href: string;
  track: { title: string; slug: string };
  /** Where the featured article lives. The topic page shows that article. */
  featured: { username: string; slug: string } | null;
  /** The topic's published articles, shown when there is no featured article. */
  alternatives: ArticleCardData[];
};

const ALTERNATIVES_LIMIT = 12;

export async function getTrackPage(slug: string): Promise<TrackPage | null> {
  "use cache";
  cacheLife("days");
  cacheTag(articleTags.trackPath(slug));
  return loadTrackPage(getDb(), slug);
}

/** The uncached query behind `getTrackPage`, for tests. */
export async function loadTrackPage(
  db: PrismaClient,
  slug: string,
  tag: (...tags: string[]) => void = cacheTag,
): Promise<TrackPage | null> {
  const track = await db.track.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      publishedAt: true,
      topics: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          slug: true,
          title: true,
          summary: true,
          featuredArticle: {
            select: {
              id: true,
              title: true,
              status: true,
              readingMinutes: true,
              author: { select: { id: true, username: true, name: true, deletedAt: true } },
            },
          },
        },
      },
    },
  });
  if (!track) return null;
  // Tagged even when hidden, so revalidating `track:<id>` on publish shows it.
  tag(articleTags.track(track.id));
  if (!track.publishedAt) return null;

  return {
    id: track.id,
    title: track.title,
    description: track.description,
    topics: track.topics.map((topic) => {
      tag(articleTags.topic(topic.id));
      const article = topic.featuredArticle;
      const live = article?.status === "PUBLISHED" && article.author.username ? article : null;
      if (live) tag(articleTags.article(live.id), articleTags.user(live.author.id));
      return {
        title: topic.title,
        summary: topic.summary,
        href: routes.topic(track.slug, topic.slug),
        featured: live
          ? {
              title: live.title,
              authorName: displayName(live.author),
              readingMinutes: live.readingMinutes,
            }
          : null,
      };
    }),
  };
}

export async function getTopicPage(track: string, topic: string): Promise<TopicPage | null> {
  "use cache";
  cacheLife("days");
  cacheTag(articleTags.topicPath(track, topic));
  return loadTopicPage(getDb(), track, topic);
}

/** The uncached query behind `getTopicPage`, for tests. */
export async function loadTopicPage(
  db: PrismaClient,
  trackSlug: string,
  topicSlug: string,
  tag: (...tags: string[]) => void = cacheTag,
): Promise<TopicPage | null> {
  const topic = await db.topic.findFirst({
    where: { slug: topicSlug, track: { slug: trackSlug } },
    select: {
      id: true,
      slug: true,
      title: true,
      summary: true,
      track: { select: { id: true, slug: true, title: true, publishedAt: true } },
      featuredArticle: {
        select: { slug: true, status: true, author: { select: { username: true } } },
      },
    },
  });
  if (!topic) return null;
  tag(articleTags.topic(topic.id), articleTags.track(topic.track.id));
  if (!topic.track.publishedAt) return null;

  const article = topic.featuredArticle;
  const username = article?.status === "PUBLISHED" ? article.author.username : null;
  const featured = article && username ? { username, slug: article.slug } : null;
  const alternatives = featured
    ? []
    : (await topicArticles(db, topic.id, ALTERNATIVES_LIMIT)).flatMap((a) => a.card ?? []);

  return {
    id: topic.id,
    title: topic.title,
    summary: topic.summary,
    href: routes.topic(topic.track.slug, topic.slug),
    track: { title: topic.track.title, slug: topic.track.slug },
    featured,
    alternatives,
  };
}

/** Every published track and topic address, to prerender at build time. [] without a database (CI). */
export async function trackParams(): Promise<{ track: string; topics: string[] }[]> {
  try {
    const tracks = await getDb().track.findMany({
      where: { publishedAt: { not: null } },
      select: { slug: true, topics: { select: { slug: true } } },
    });
    return tracks.map((t) => ({ track: t.slug, topics: t.topics.map((topic) => topic.slug) }));
  } catch (error) {
    console.warn(
      "Not prerendering tracks: the database isn't reachable.",
      (error as Error).message,
    );
    return [];
  }
}
