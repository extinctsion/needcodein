import Image from "next/image";
import NextLink from "next/link";
import type { ReactNode } from "react";
import { AwardIcon, CommentIcon, HeartIcon } from "@/components/icons";
import { Avatar, BadgePill, ButtonLink, Card, Tag, TagChip } from "@/components/ui";
import type { FeaturedArticle, Feed, FeedArticle, FeedSidebar } from "@/lib/feed/public";
import {
  FEED_SORTS,
  MAX_PAGE,
  PAGE_SIZE,
  TOP_PERIODS,
  feedHref,
  type FeedQuery,
} from "@/lib/feed/query";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/cn";

const SORT_LABELS = {
  relevant: "Relevant",
  latest: "Latest",
  top: "Top",
  following: "Following",
} as const;
const PERIOD_LABELS = { week: "This week", month: "This month", all: "All time" } as const;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function AuthorName({ author }: { author: FeedArticle["author"] }) {
  return author.username ? (
    <NextLink
      href={routes.profile(author.username)}
      className="text-sm font-semibold text-text no-underline hover:underline"
    >
      {author.name}
    </NextLink>
  ) : (
    <span className="text-sm font-semibold">{author.name}</span>
  );
}

function Counts({ article }: { article: FeedArticle }) {
  return (
    <span className="flex items-center gap-4 text-sm text-muted">
      <span className="flex items-center gap-1.5">
        <HeartIcon size={17} />
        <span className="sr-only">Reactions:</span>
        {article.reactions}
      </span>
      <span className="flex items-center gap-1.5">
        <CommentIcon size={17} />
        <span className="sr-only">Comments:</span>
        {article.comments}
      </span>
    </span>
  );
}

function Tags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Tags">
      {tags.map((tag) => (
        <li key={tag}>
          <Tag slug={tag} />
        </li>
      ))}
    </ul>
  );
}

export function FeaturedCard({ article }: { article: FeaturedArticle }) {
  return (
    <Card as="article" size="lg" padded={false}>
      {article.coverUrl ? (
        <div className="relative aspect-[1000/420] w-full border-b border-border bg-sunk">
          <Image
            src={article.coverUrl}
            alt=""
            fill
            priority
            sizes="(min-width: 1024px) 850px, 100vw"
            className="object-cover"
          />
        </div>
      ) : null}
      <div className="flex flex-col gap-3.5 p-6">
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <BadgePill icon={<AwardIcon size={14} />}>Featured for this topic</BadgePill>
          <NextLink href={article.topic.href} className="text-muted no-underline hover:underline">
            {article.topic.trackTitle} · {article.topic.title}
          </NextLink>
        </div>
        <h2 className="m-0 text-[28px] leading-[1.15] font-semibold tracking-[-0.01em] sm:text-4xl">
          <NextLink href={article.href} className="text-text no-underline hover:underline">
            {article.title}
          </NextLink>
        </h2>
        <p className="m-0 leading-relaxed text-muted">{article.description}</p>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2.5">
            <Avatar name={article.author.name} src={article.author.avatarUrl} />
            <div className="flex flex-col gap-0.5">
              <AuthorName author={article.author} />
              <span className="text-[13px] text-muted">
                {formatDate(article.publishedAt)} · {article.readingMinutes} min read
              </span>
            </div>
          </div>
          <Counts article={article} />
        </div>
      </div>
    </Card>
  );
}

/** `children` (a search snippet, say) goes under the title. */
export function FeedCard({ article, children }: { article: FeedArticle; children?: ReactNode }) {
  return (
    <Card as="article" className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        <Avatar name={article.author.name} src={article.author.avatarUrl} size="sm" />
        <div className="flex flex-col">
          <AuthorName author={article.author} />
          <span className="text-[13px] text-muted">{formatDate(article.publishedAt)}</span>
        </div>
      </div>
      <h3 className="m-0 text-[23px] leading-tight font-semibold">
        <NextLink href={article.href} className="text-text no-underline hover:underline">
          {article.title}
        </NextLink>
      </h3>
      {children}
      <Tags tags={article.tags} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Counts article={article} />
        <span className="text-sm text-muted">{article.readingMinutes} min read</span>
      </div>
    </Card>
  );
}

const sortLinkClasses = (current: boolean) =>
  cn(
    "inline-flex min-h-11 items-center rounded-lg border px-3.5 text-[15px] no-underline",
    current
      ? "border-border bg-surface font-semibold text-text"
      : "border-transparent text-muted hover:text-text",
  );

/** Sort tabs, Top's period and the tag chips. All links, so they work without JavaScript. */
export function FeedControls({
  query,
  filterTags,
}: {
  query: FeedQuery;
  filterTags: FeedSidebar["filterTags"];
}) {
  // A tag reached from an article card may not be among the most used: show it anyway.
  const chips =
    query.tag && !filterTags.some((tag) => tag.slug === query.tag)
      ? [...filterTags, { slug: query.tag, name: `#${query.tag}` }]
      : filterTags;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <nav aria-label="Sort feed" className="flex gap-1">
          {FEED_SORTS.map((sort) => (
            <NextLink
              key={sort}
              href={feedHref({ ...query, sort, page: 1 })}
              aria-current={query.sort === sort ? "page" : undefined}
              className={sortLinkClasses(query.sort === sort)}
            >
              {SORT_LABELS[sort]}
            </NextLink>
          ))}
        </nav>
        <nav aria-label="Filter by tag" className="max-w-full overflow-x-auto pb-0.5">
          <ul className="m-0 flex list-none gap-2 p-0">
            <li>
              <TagChip href={feedHref({ ...query, tag: null, page: 1 })} selected={!query.tag}>
                All
              </TagChip>
            </li>
            {chips.map((tag) => (
              <li key={tag.slug}>
                <TagChip
                  href={feedHref({ ...query, tag: tag.slug, page: 1 })}
                  selected={query.tag === tag.slug}
                  className="whitespace-nowrap"
                >
                  {tag.name}
                </TagChip>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      {query.sort === "top" ? (
        <nav aria-label="Top articles from" className="flex gap-1">
          {TOP_PERIODS.map((period) => (
            <NextLink
              key={period}
              href={feedHref({ ...query, period, page: 1 })}
              aria-current={query.period === period ? "page" : undefined}
              className={sortLinkClasses(query.period === period)}
            >
              {PERIOD_LABELS[period]}
            </NextLink>
          ))}
        </nav>
      ) : null}
    </div>
  );
}

export function FeedList({ query, feed }: { query: FeedQuery; feed: Feed }) {
  const { featured, articles, hasMore } = feed;
  if (!featured && articles.length === 0 && query.sort === "following") {
    return (
      <Card className="flex flex-col items-start gap-3">
        <p className="m-0 text-muted">
          Nothing here yet. Follow authors from their profiles, or a tag from its feed, and their
          new articles show up here.
        </p>
        <ButtonLink href={feedHref({ sort: "latest" })} variant="secondary">
          Browse the latest articles
        </ButtonLink>
      </Card>
    );
  }
  if (!featured && articles.length === 0) {
    return (
      <Card className="flex flex-col items-start gap-3">
        <p className="m-0 text-muted">
          {query.tag
            ? `No articles tagged #${query.tag} yet.`
            : query.sort === "top" && query.period !== "all"
              ? "Nothing published in this period yet."
              : "No articles yet."}
        </p>
        <ButtonLink href={routes.write}>Write the first one</ButtonLink>
      </Card>
    );
  }
  const nextPage = query.page + 1;
  return (
    <>
      {featured ? <FeaturedCard article={featured} /> : null}
      <ol className="m-0 flex list-none flex-col gap-4 p-0" aria-label="Articles">
        {articles.map((article, index) => (
          // The id lets "Load more" jump to where the new articles start.
          <li key={article.id} id={`item-${index + 1}`} className="scroll-mt-4">
            <FeedCard article={article} />
          </li>
        ))}
      </ol>
      {hasMore && nextPage <= MAX_PAGE ? (
        <ButtonLink
          variant="secondary"
          className="self-center"
          href={feedHref({ ...query, page: nextPage }, `item-${query.page * PAGE_SIZE + 1}`)}
        >
          Load more
        </ButtonLink>
      ) : hasMore ? (
        <p className="m-0 text-center text-sm text-muted">
          That’s as far as this list goes. Try{" "}
          <NextLink href={feedHref({ sort: "latest", tag: query.tag })}>Latest</NextLink> or a tag.
        </p>
      ) : null}
    </>
  );
}

export function FeedSidebarView({ sidebar }: { sidebar: FeedSidebar }) {
  return (
    <>
      {sidebar.tracks.length > 0 ? (
        <Card as="section" aria-labelledby="tracks-heading" className="flex flex-col gap-3 p-5">
          <h2 id="tracks-heading" className="m-0 text-xl font-semibold">
            Learning tracks
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {sidebar.tracks.map((track) => (
              <li key={track.href}>
                <NextLink
                  href={track.href}
                  className="flex flex-col gap-0.5 rounded-control bg-sunk px-3.5 py-3 no-underline hover:bg-border"
                >
                  <span className="text-[15px] font-semibold text-text">{track.title}</span>
                  {track.topics.length > 0 ? (
                    <span className="text-[13px] text-muted">{track.topics.join(" → ")}</span>
                  ) : null}
                </NextLink>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {sidebar.wanted.length > 0 ? (
        <Card as="section" aria-labelledby="wanted-heading" className="flex flex-col gap-2 p-5">
          <h2 id="wanted-heading" className="m-0 text-xl font-semibold">
            Can you write it better?
          </h2>
          <p className="m-0 text-sm leading-relaxed text-muted">
            The best submission for a topic becomes its featured article, and you earn a badge.
          </p>
          <ul className="m-0 flex list-none flex-col p-0">
            {sidebar.wanted.map((topic) => (
              <li
                key={topic.writeHref}
                className="flex items-center justify-between gap-3 border-t border-border py-1.5 text-sm"
              >
                <span>{topic.title}</span>
                <NextLink
                  href={topic.writeHref}
                  className="inline-flex min-h-11 flex-none items-center font-semibold text-accent-text no-underline hover:underline"
                >
                  Submit yours<span className="sr-only">: {topic.title}</span>
                </NextLink>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {sidebar.trendingTags.length > 0 ? (
        <Card as="section" aria-labelledby="trending-heading" className="flex flex-col gap-3 p-5">
          <h2 id="trending-heading" className="m-0 text-xl font-semibold">
            Trending tags
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {sidebar.trendingTags.map((tag) => (
              <li key={tag}>
                <TagChip href={feedHref({ tag })} className="px-2.5 py-1.5">
                  #{tag}
                </TagChip>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
