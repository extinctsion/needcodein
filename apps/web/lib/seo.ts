import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { getDb, type PrismaClient } from "@needcode/db";
import { articleTags, type ArticlePage } from "@/lib/articles/public";
import { routes } from "@/lib/routes";
import { SITE_NAME } from "@/lib/site";

// Search engine helpers: Article JSON-LD, the sitemap's entries and the generated share image.
// See docs/seo.md.

/**
 * The article's share image: its cover, or a generated card (app/api/og/[username]/[slug]).
 * `href` is always /@username/slug, already encoded.
 */
export function articleImage(article: Pick<ArticlePage, "coverUrl" | "href">): string {
  return article.coverUrl ?? `/api/og${article.href.replace(/^\/@/, "/")}`;
}

/** schema.org Article for the article page, with absolute URLs. */
export function articleJsonLd(article: ArticlePage, base: URL) {
  const url = new URL(article.href, base).href;
  const { author } = article;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.description || undefined,
    url,
    mainEntityOfPage: url,
    image: new URL(articleImage(article), base).href,
    datePublished: article.publishedAt,
    dateModified: article.revisedAt ?? article.publishedAt,
    keywords: article.tags.length > 0 ? article.tags.join(", ") : undefined,
    author: {
      "@type": "Person",
      name: author.name,
      url: author.username ? new URL(routes.profile(author.username), base).href : undefined,
    },
    publisher: { "@type": "Organization", name: SITE_NAME, url: base.href },
    license: "https://creativecommons.org/licenses/by-sa/4.0/",
  };
}

export type SitemapData = {
  tracks: { slug: string; updatedAt: Date; topics: { slug: string; updatedAt: Date }[] }[];
  articles: { slug: string; username: string; updatedAt: Date }[];
  profiles: { username: string; updatedAt: Date }[];
};

/** Every public, indexable page, as absolute URLs. */
export function sitemapEntries(data: SitemapData, base: URL): MetadataRoute.Sitemap {
  const at = (path: string) => new URL(path, base).href;
  return [
    { url: at(routes.home), changeFrequency: "daily", priority: 1 },
    ...[routes.terms, routes.privacy, routes.codeOfConduct, routes.licence].map((path) => ({
      url: at(path),
      priority: 0.1,
    })),
    ...data.tracks.flatMap((track) => [
      { url: at(routes.track(track.slug)), lastModified: track.updatedAt, priority: 0.8 },
      ...track.topics.map((topic) => ({
        url: at(routes.topic(track.slug, topic.slug)),
        lastModified: topic.updatedAt,
        priority: 0.7,
      })),
    ]),
    ...data.articles.map((a) => ({
      url: at(routes.article(a.username, a.slug)),
      lastModified: a.updatedAt,
      priority: 0.6,
    })),
    ...data.profiles.map((p) => ({
      url: at(routes.profile(p.username)),
      lastModified: p.updatedAt,
      priority: 0.3,
    })),
  ];
}

/**
 * Published articles, tracks and the profiles of their authors. Cached until a publish or
 * archive revalidates the feed tag. Empty when the build has no database (CI).
 * shortcut: one sitemap holds at most 50,000 URLs; split with generateSitemaps() before that.
 */
export async function getSitemapData(): Promise<SitemapData> {
  "use cache";
  cacheLife("hours");
  cacheTag(articleTags.feed);
  try {
    return await loadSitemapData(getDb());
  } catch (error) {
    console.warn("Empty sitemap: the database isn't reachable.", (error as Error).message);
    return { tracks: [], articles: [], profiles: [] };
  }
}

/** Signed-in and per-request pages stay out of the index; share images stay fetchable. */
export function robotsRules(base: URL): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/api/og/"],
      disallow: [
        "/api/",
        "/u/",
        routes.search,
        routes.write,
        routes.dashboard,
        routes.settings,
        routes.notifications,
        routes.onboarding,
        routes.signIn,
      ],
    },
    sitemap: new URL("/sitemap.xml", base).href,
  };
}

/** The uncached query behind `getSitemapData`, for tests. Hidden tracks are left out. */
export async function loadSitemapData(db: PrismaClient): Promise<SitemapData> {
  const [tracks, articles] = await Promise.all([
    db.track.findMany({
      where: { publishedAt: { not: null } },
      select: {
        slug: true,
        updatedAt: true,
        topics: { select: { slug: true, updatedAt: true } },
      },
    }),
    db.article.findMany({
      where: { status: "PUBLISHED", author: { username: { not: null }, bannedAt: null } },
      orderBy: { publishedAt: "desc" },
      select: { slug: true, updatedAt: true, author: { select: { username: true } } },
    }),
  ]);
  const profiles = new Map<string, Date>();
  for (const a of articles) {
    const username = a.author.username!;
    const seen = profiles.get(username);
    if (!seen || seen < a.updatedAt) profiles.set(username, a.updatedAt);
  }
  return {
    tracks,
    articles: articles.map((a) => ({
      slug: a.slug,
      username: a.author.username!,
      updatedAt: a.updatedAt,
    })),
    profiles: [...profiles].map(([username, updatedAt]) => ({ username, updatedAt })),
  };
}
