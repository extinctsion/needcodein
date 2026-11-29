import type { Metadata } from "next";
import { Suspense } from "react";
import { FeedCard } from "@/components/feed/feed-view";
import { SearchInput } from "@/components/search-input";
import { SearchIcon } from "@/components/icons";
import { Button, ButtonLink, Card, Link, SkeletonCardList, TagChip } from "@/components/ui";
import { MAX_PAGE, PAGE_SIZE, feedHref } from "@/lib/feed/query";
import { search } from "@/lib/search/public";
import {
  MAX_QUERY_LENGTH,
  parseSearchQuery,
  searchHref,
  type SnippetPart,
} from "@/lib/search/query";
import { routes } from "@/lib/routes";

// Search results for /search?q=… from the header's search box. See docs/search.md.

export const metadata: Metadata = {
  title: "Search",
  // Result pages are endless near-duplicates; keep them out of search engines.
  robots: { index: false },
};

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <main className="mx-auto box-border flex w-full max-w-page flex-1 flex-col gap-5 px-4 pt-6 pb-16 sm:px-6">
      <Suspense
        fallback={
          <>
            <SearchForm q="" />
            <SkeletonCardList label="Searching…" />
          </>
        }
      >
        <Results searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** Also the only search box on phones, where the header shows just a search link. */
function SearchForm({ q }: { q: string }) {
  return (
    <form role="search" action={routes.search} method="get" className="flex flex-col gap-2">
      <h1 className="m-0 text-[28px] leading-tight font-semibold">
        <label htmlFor="search-page-q">Search</label>
      </h1>
      <div className="flex gap-2">
        <div className="relative flex flex-auto items-center">
          <SearchIcon size={18} className="pointer-events-none absolute left-3.5 text-muted" />
          <SearchInput
            id="search-page-q"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={MAX_QUERY_LENGTH}
            placeholder="Articles, topics, tags…"
            className="h-11 w-full rounded-control border border-border bg-bg pr-3.5 pl-[42px] text-[15px] text-text placeholder:text-muted"
          />
        </div>
        <Button type="submit">Search</Button>
      </div>
    </form>
  );
}

function Snippet({ parts }: { parts: SnippetPart[] }) {
  if (parts.length === 0) return null;
  return (
    <p className="m-0 text-[15px] leading-relaxed text-muted">
      {parts.map((part, i) =>
        part.hit ? (
          <mark key={i} className="rounded-sm bg-accent-soft px-0.5 font-semibold text-text">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </p>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const query = parseSearchQuery(await searchParams);
  const { q, page } = query;
  if (!q) {
    return (
      <>
        <SearchForm q="" />
        <p className="m-0 text-muted">
          Search article titles and text, topics and tags. Use quotes for a phrase and a minus to
          leave a word out: <code>&quot;consistent hashing&quot; -redis</code>.
        </p>
      </>
    );
  }

  const { articles, topics, tags, hasMore } = await search(query);
  const found = articles.length + topics.length + tags.length > 0;
  return (
    <>
      <SearchForm q={q} />
      <p className="m-0 text-muted" role="status">
        {found
          ? `${articles.length}${hasMore ? "+" : ""} article${articles.length === 1 ? "" : "s"} for “${q}”`
          : `Nothing found for “${q}”.`}
      </p>

      {!found ? (
        <Card className="flex flex-col items-start gap-3">
          <p className="m-0 text-muted">
            Try fewer or different words, or browse the <Link href={routes.home}>home feed</Link>.
            Can’t find the topic you’re after? Write about it.
          </p>
          <ButtonLink href={routes.write}>Write an article</ButtonLink>
        </Card>
      ) : null}

      {topics.length > 0 ? (
        <section aria-labelledby="topics-heading" className="flex flex-col gap-2">
          <h2 id="topics-heading" className="m-0 text-xl font-semibold">
            Topics
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {topics.map((topic) => (
              <li key={topic.href}>
                <TagChip href={topic.href} className="min-h-11">
                  {topic.title}
                  <span className="ml-1.5 text-muted">· {topic.trackTitle}</span>
                </TagChip>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tags.length > 0 ? (
        <section aria-labelledby="tags-heading" className="flex flex-col gap-2">
          <h2 id="tags-heading" className="m-0 text-xl font-semibold">
            Tags
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {tags.map((tag) => (
              <li key={tag.slug}>
                <TagChip href={feedHref({ tag: tag.slug })} className="min-h-11">
                  #{tag.slug}
                </TagChip>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {articles.length > 0 ? (
        <section aria-labelledby="articles-heading" className="flex flex-col gap-3">
          <h2 id="articles-heading" className="m-0 text-xl font-semibold">
            Articles
          </h2>
          <ol className="m-0 flex list-none flex-col gap-4 p-0">
            {articles.map((article, index) => (
              // The id lets "Load more" jump to where the new results start.
              <li key={article.id} id={`item-${index + 1}`} className="scroll-mt-4">
                <FeedCard article={article}>
                  <Snippet parts={article.snippet} />
                </FeedCard>
              </li>
            ))}
          </ol>
          {hasMore && page < MAX_PAGE ? (
            <ButtonLink
              variant="secondary"
              className="self-center"
              href={searchHref(q, page + 1, `item-${page * PAGE_SIZE + 1}`)}
            >
              Load more
            </ButtonLink>
          ) : hasMore ? (
            <p className="m-0 text-center text-sm text-muted">
              That’s as far as results go. Try adding a word to narrow the search.
            </p>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
