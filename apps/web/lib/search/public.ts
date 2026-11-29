import { cacheLife, cacheTag } from "next/cache";
import { getDb, Prisma, type PrismaClient } from "@needcode/db";
import { articleTags } from "@/lib/articles/public";
import { cardSelect, toCard, type FeedArticle } from "@/lib/feed/public";
import { routes } from "@/lib/routes";
import { HIT_END, HIT_START, parseSnippet, type SnippetPart } from "./query";

// Postgres full-text search over articles, topics and tags (PRD §5.2). Articles match on their
// own title and body (the generated "searchVector"), or through their topic or a tag. See
// docs/search.md.

export type SearchResults = {
  articles: (FeedArticle & { snippet: SnippetPart[] })[];
  topics: { title: string; href: string; trackTitle: string }[];
  tags: { slug: string; name: string }[];
};

export const RESULT_LIMIT = 20;
const TOPIC_LIMIT = 5;
const TAG_LIMIT = 8;

// A topic or tag match counts about as much as a strong title match.
const TOPIC_BOOST = Prisma.raw("0.5");
const TAG_BOOST = Prisma.raw("0.3");

const HEADLINE_OPTIONS = `MaxFragments=2,MaxWords=30,MinWords=12,FragmentDelimiter=" … ",StartSel=${HIT_START},StopSel=${HIT_END}`;

export async function search(q: string): Promise<SearchResults> {
  "use cache";
  cacheLife("minutes");
  cacheTag(articleTags.feed);
  return loadSearch(getDb(), q);
}

/** The uncached query behind `search`, for tests. */
export async function loadSearch(db: PrismaClient, q: string): Promise<SearchResults> {
  const empty: SearchResults = { articles: [], topics: [], tags: [] };
  if (!q) return empty;

  // websearch_to_tsquery never errors: it accepts "quotes", OR and -minus, and ignores the rest.
  // shortcut: topic and tag vectors are computed per query, fine for hundreds of rows; add
  // generated columns with GIN indexes if those tables grow into the thousands.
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
        coalesce(to_tsvector('english', tp.title || ' ' || coalesce(tp.summary, '')) @@ q.q, false) AS topic_hit,
        EXISTS (SELECT 1 FROM "ArticleTag" at JOIN "Tag" t ON t.id = at."tagId"
          WHERE at."articleId" = a.id
            AND to_tsvector('english', t.name || ' ' || replace(t.slug, '-', ' ')) @@ q.q) AS tag_hit
      ) m
      WHERE a.status = 'PUBLISHED' AND u.username IS NOT NULL AND numnode(q.q) > 0
        AND (a."searchVector" @@ q.q OR m.topic_hit OR m.tag_hit)
      ORDER BY ts_rank(a."searchVector", q.q)
          + CASE WHEN m.topic_hit THEN ${TOPIC_BOOST} ELSE 0 END
          + CASE WHEN m.tag_hit THEN ${TAG_BOOST} ELSE 0 END DESC,
        a."publishedAt" DESC, a.id
      LIMIT ${RESULT_LIMIT}`,
    db.$queryRaw<{ title: string; slug: string; trackSlug: string; trackTitle: string }[]>`
      SELECT tp.title, tp.slug, tr.slug AS "trackSlug", tr.title AS "trackTitle"
      FROM "Topic" tp
      JOIN "Track" tr ON tr.id = tp."trackId",
        websearch_to_tsquery('english', ${q}) q
      WHERE to_tsvector('english', tp.title || ' ' || coalesce(tp.summary, '')) @@ q
      ORDER BY ts_rank(to_tsvector('english', tp.title || ' ' || coalesce(tp.summary, '')), q) DESC,
        tr.position, tp.position
      LIMIT ${TOPIC_LIMIT}`,
    db.$queryRaw<{ slug: string; name: string }[]>`
      SELECT t.slug, t.name
      FROM "Tag" t, websearch_to_tsquery('english', ${q}) q
      WHERE to_tsvector('english', t.name || ' ' || replace(t.slug, '-', ' ')) @@ q
        AND EXISTS (SELECT 1 FROM "ArticleTag" at JOIN "Article" a ON a.id = at."articleId"
          WHERE at."tagId" = t.id AND a.status = 'PUBLISHED')
      ORDER BY t.slug
      LIMIT ${TAG_LIMIT}`,
  ]);

  const rows = await db.article.findMany({
    where: { id: { in: ranked.map((row) => row.id) } },
    select: cardSelect,
  });
  const byId = new Map(rows.map((row) => [row.id, toCard(row)]));
  return {
    articles: ranked.flatMap(({ id, headline }) => {
      const card = byId.get(id);
      return card ? [{ ...card, snippet: parseSnippet(headline) }] : [];
    }),
    topics: topics.map((topic) => ({
      title: topic.title,
      href: routes.topic(topic.trackSlug, topic.slug),
      trackTitle: topic.trackTitle,
    })),
    tags,
  };
}
