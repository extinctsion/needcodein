import { cacheLife, cacheTag } from "next/cache";
import { getDb, Prisma, type PrismaClient } from "@needcode/db";
import { articleTags } from "@/lib/articles/public";
import { cardSelect, toCard, type FeedArticle } from "@/lib/feed/public";
import { routes } from "@/lib/routes";
import { PAGE_SIZE } from "@/lib/feed/query";
import {
  HIT_END,
  HIT_START,
  parseSnippet,
  prefixQuery,
  type SearchQuery,
  type SnippetPart,
} from "./query";

// Postgres full-text search over articles, topics and tags (PRD §5.2). Articles match on their
// own title and body (the generated "searchVector"), or through their topic or a tag. See
// docs/search.md.

export type SearchResults = {
  articles: (FeedArticle & { snippet: SnippetPart[] })[];
  topics: { title: string; href: string; trackTitle: string }[];
  tags: { slug: string; name: string }[];
  hasMore: boolean;
};

const TOPIC_LIMIT = 5;
const TAG_LIMIT = 8;

// A topic or tag match counts about as much as a strong title match.
const TOPIC_BOOST = Prisma.raw("0.5");
const TAG_BOOST = Prisma.raw("0.3");

const HEADLINE_OPTIONS = `MaxFragments=2,MaxWords=30,MinWords=12,FragmentDelimiter=" … ",StartSel=${HIT_START},StopSel=${HIT_END}`;

export async function search(query: SearchQuery): Promise<SearchResults> {
  "use cache";
  cacheLife("minutes");
  cacheTag(articleTags.feed);
  return loadSearch(getDb(), query);
}

/** The uncached query behind `search`, for tests. */
export async function loadSearch(
  db: PrismaClient,
  { q, page }: SearchQuery,
): Promise<SearchResults> {
  if (!q) return { articles: [], topics: [], tags: [], hasMore: false };
  // "Load more" renders every page so far, like the feed, so it works without JavaScript.
  const limit = page * PAGE_SIZE;

  // websearch_to_tsquery never errors: it accepts "quotes", OR and -minus, and ignores the rest.
  const [ranked, topics, tags] = await Promise.all([
    db.$queryRaw<{ id: string; headline: string }[]>`
      WITH q AS (SELECT websearch_to_tsquery('english', ${q}) AS q)
      SELECT a.id,
        ts_headline('english', regexp_replace(a."bodyMarkdown", '(\`\`\`|~~~).*?\\1', ' ', 'g'),
          q.q, ${HEADLINE_OPTIONS}) AS headline
      FROM "Article" a
      CROSS JOIN q
      JOIN "User" u ON u.id = a."authorId"
      LEFT JOIN "Topic" tp ON tp.id = a."topicId"
      CROSS JOIN LATERAL (SELECT
        coalesce(tp."searchVector" @@ q.q, false) AS topic_hit,
        EXISTS (SELECT 1 FROM "ArticleTag" at JOIN "Tag" t ON t.id = at."tagId"
          WHERE at."articleId" = a.id
            AND t."searchVector" @@ q.q) AS tag_hit
      ) m
      WHERE a.status = 'PUBLISHED' AND u.username IS NOT NULL AND numnode(q.q) > 0
        AND (a."searchVector" @@ q.q OR m.topic_hit OR m.tag_hit)
      ORDER BY ts_rank(a."searchVector", q.q)
          + CASE WHEN m.topic_hit THEN ${TOPIC_BOOST} ELSE 0 END
          + CASE WHEN m.tag_hit THEN ${TAG_BOOST} ELSE 0 END DESC,
        a."publishedAt" DESC, a.id
      LIMIT ${limit + 1}`,
    db.$queryRaw<{ title: string; slug: string; trackSlug: string; trackTitle: string }[]>`
      SELECT tp.title, tp.slug, tr.slug AS "trackSlug", tr.title AS "trackTitle"
      FROM "Topic" tp
      JOIN "Track" tr ON tr.id = tp."trackId",
        websearch_to_tsquery('english', ${q}) q
      WHERE tp."searchVector" @@ q AND tr."publishedAt" IS NOT NULL
      ORDER BY ts_rank(tp."searchVector", q) DESC,
        tr.position, tp.position
      LIMIT ${TOPIC_LIMIT}`,
    db.$queryRaw<{ slug: string; name: string }[]>`
      SELECT t.slug, t.name
      FROM "Tag" t, websearch_to_tsquery('english', ${q}) q
      WHERE t."searchVector" @@ q
        AND EXISTS (SELECT 1 FROM "ArticleTag" at JOIN "Article" a ON a.id = at."articleId"
          WHERE at."tagId" = t.id AND a.status = 'PUBLISHED')
      ORDER BY t.slug
      LIMIT ${TAG_LIMIT}`,
  ]);

  const shown = ranked.slice(0, limit);
  const rows = await db.article.findMany({
    where: { id: { in: shown.map((row) => row.id) } },
    select: cardSelect,
  });
  const byId = new Map(rows.map((row) => [row.id, toCard(row)]));
  return {
    articles: shown.flatMap(({ id, headline }) => {
      const card = byId.get(id);
      return card ? [{ ...card, snippet: parseSnippet(headline) }] : [];
    }),
    topics: topics.map((topic) => ({
      title: topic.title,
      href: routes.topic(topic.trackSlug, topic.slug),
      trackTitle: topic.trackTitle,
    })),
    tags,
    hasMore: ranked.length > limit,
  };
}

export const SUGGESTION_LIMIT = 6;

/** Titles to suggest in the search box while typing: topics first, then published articles. */
export async function suggest(q: string): Promise<string[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(articleTags.feed);
  return loadSuggestions(getDb(), q);
}

/** The uncached query behind `suggest`, for tests. */
export async function loadSuggestions(db: PrismaClient, q: string): Promise<string[]> {
  const tsquery = prefixQuery(q);
  if (!tsquery) return [];
  const rows = await db.$queryRaw<{ title: string }[]>`
    WITH q AS (SELECT to_tsquery('english', ${tsquery}) AS q)
    (SELECT tp.title, 1 AS kind, ts_rank(tp."searchVector", q.q) AS rank
      FROM "Topic" tp JOIN "Track" tr ON tr.id = tp."trackId", q
      WHERE tp."searchVector" @@ q.q AND tr."publishedAt" IS NOT NULL)
    UNION ALL
    (SELECT a.title, 2, ts_rank(a."searchVector", q.q)
      FROM "Article" a JOIN "User" u ON u.id = a."authorId", q
      WHERE a.status = 'PUBLISHED' AND u.username IS NOT NULL AND a."searchVector" @@ q.q)
    ORDER BY kind, rank DESC, title
    LIMIT ${SUGGESTION_LIMIT * 2}`;
  return [...new Set(rows.map((row) => row.title))].slice(0, SUGGESTION_LIMIT);
}
