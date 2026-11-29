import { Suspense, type ReactNode } from "react";
import { FeedControls, FeedList, FeedSidebarView } from "@/components/feed/feed-view";
import { getDb } from "@needcode/db";
import { Follow } from "@/components/follow";
import { ButtonLink, Card, Loading, Skeleton, SkeletonCard, SkeletonText } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/server";
import { getFeed, getFeedShell, getFeedSidebar, loadFeed } from "@/lib/feed/public";
import { feedHref, parseFeedQuery } from "@/lib/feed/query";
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
  // Only the Following sort and tag follow buttons depend on who is looking.
  const viewer =
    query.sort === "following" || query.tag ? await getCurrentUser().catch(() => null) : null;
  const [feed, sidebar] = await Promise.all([
    query.sort === "following" ? loadFeed(getDb(), query, viewer?.id) : getFeed(query),
    getFeedSidebar(),
  ]);
  const here = feedHref(query);
  return (
    <>
      <FeedControls query={query} filterTags={sidebar.filterTags} />
      <Columns
        main={
          <>
            {query.tag ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="m-0 text-2xl">#{query.tag}</h2>
                <Follow
                  viewer={viewer}
                  target={{ kind: "tag", slug: query.tag }}
                  name={`#${query.tag}`}
                  returnTo={here}
                />
              </div>
            ) : null}
            {query.sort === "following" && !viewer ? (
              <Card className="flex flex-col items-start gap-3">
                <p className="m-0 text-muted">
                  Sign in to see new articles from the people and tags you follow.
                </p>
                <ButtonLink href={`${routes.signIn}?next=${encodeURIComponent(here)}`}>
                  Sign in
                </ButtonLink>
              </Card>
            ) : (
              <FeedList query={query} feed={feed} />
            )}
          </>
        }
        sidebar={<FeedSidebarView sidebar={sidebar} />}
      />
    </>
  );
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
