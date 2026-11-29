import { Suspense, type ReactNode } from "react";
import { getDb } from "@needcode/db";
import { FeedControls, FeedList, FeedSidebarView } from "@/components/feed/feed-view";
import { FollowControl } from "@/components/follow-control";
import { ButtonLink, Card, Loading, Skeleton, SkeletonCard, SkeletonText } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/server";
import { getFeed, getFeedShell, getFeedSidebar, loadFeed, type Feed } from "@/lib/feed/public";
import { feedHref, parseFeedQuery, type FeedQuery } from "@/lib/feed/query";
import { routes } from "@/lib/routes";

// The home feed: sorts, tag filter, a featured article and the sidebar. Built from links only.
// The query string is read at request time, so the feed streams in; the prerendered shell also
// carries the default first page in <noscript>, for readers without JavaScript. See docs/feed.md.

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto box-border flex w-full max-w-page flex-1 flex-col gap-5 px-4 pt-6 pb-16 sm:px-6">
      <h1 className="sr-only">needcode: system design and DSA articles</h1>
      <Suspense fallback={<FeedFallback />}>
        <FeedPage searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function Columns({ main, sidebar }: { main: ReactNode; sidebar: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="flex min-w-0 flex-[999_1_600px] flex-col gap-4">{main}</div>
      <aside aria-label="Explore" className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
        {sidebar}
      </aside>
    </div>
  );
}

async function FeedPage({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const query = parseFeedQuery(await searchParams);
  const [feed, sidebar] = await Promise.all([loadFeedFor(query), getFeedSidebar()]);
  return (
    <>
      <FeedControls query={query} filterTags={sidebar.filterTags} />
      {query.tag && feed && (feed.featured || feed.articles.length > 0) ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="m-0 text-2xl">#{query.tag}</h2>
          <Suspense fallback={null}>
            <FollowControl
              kind="tag"
              target={query.tag}
              label={`#${query.tag}`}
              returnTo={feedHref({ tag: query.tag })}
            />
          </Suspense>
        </div>
      ) : null}
      <Columns
        main={
          feed ? (
            <FeedList query={query} feed={feed} />
          ) : (
            <Card className="flex flex-col items-start gap-3">
              <p className="m-0 text-muted">
                Sign in to see new articles from the people and tags you follow.
              </p>
              <ButtonLink
                href={`${routes.signIn}?next=${encodeURIComponent(feedHref({ sort: "following" }))}`}
              >
                Sign in
              </ButtonLink>
            </Card>
          )
        }
        sidebar={<FeedSidebarView sidebar={sidebar} />}
      />
    </>
  );
}

/** The feed for `query`. Following is per reader and uncached; null when signed out. */
async function loadFeedFor(query: FeedQuery): Promise<Feed | null> {
  if (query.sort !== "following") return getFeed(query);
  const viewer = await getCurrentUser().catch(() => null);
  return viewer ? loadFeed(getDb(), query, viewer.id) : null;
}

/** Prerendered into the page shell, so its data is loaded at build time and then cached. */
async function FeedFallback() {
  const shell = await getFeedShell();
  return (
    <>
      <Loading label="Loading articles…" className="flex flex-col gap-5 noscript:hidden">
        <div className="flex flex-wrap gap-2">
          {["w-24", "w-20", "w-16", "w-20"].map((width, i) => (
            <Skeleton key={i} className={`h-11 rounded-lg ${width}`} />
          ))}
        </div>
        <Columns
          main={[0, 1, 2].map((i) => (
            <SkeletonCard key={i} />
          ))}
          sidebar={[0, 1].map((i) => (
            <Card key={i} className="flex flex-col gap-3">
              <Skeleton className="h-5 w-2/5 rounded-md" />
              <SkeletonText lines={4} />
            </Card>
          ))}
        />
      </Loading>
      {shell ? (
        <noscript>
          <div className="flex flex-col gap-5">
            <p className="m-0 text-muted">
              Showing the most relevant articles. Sorting, tag filters and “Load more” need
              JavaScript.
            </p>
            <Columns
              main={
                <FeedList query={parseFeedQuery({})} feed={{ ...shell.feed, hasMore: false }} />
              }
              sidebar={<FeedSidebarView sidebar={shell.sidebar} />}
            />
          </div>
        </noscript>
      ) : null}
    </>
  );
}
