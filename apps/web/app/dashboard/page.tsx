import type { Metadata } from "next";
import NextLink from "@/components/ui/next-link";
import { Suspense } from "react";
import { getDb } from "@needcode/db";
import { BadgePill, ButtonLink, Card, SkeletonCardList, TagChip } from "@/components/ui";
import {
  DASHBOARD_FILTERS,
  DASHBOARD_LIMIT,
  loadDashboard,
  parseDashboardFilter,
  type DashboardArticle,
  type DashboardFilter,
} from "@/lib/articles/dashboard";
import { REVISION_STATUS_LABELS, STATUS_LABELS } from "@/lib/articles/draft";
import { requireOnboardedUserOrRedirect } from "@/lib/auth/server";
import { routes } from "@/lib/routes";
import { ReviewerNote } from "../write/reviewer-note";

export const metadata: Metadata = {
  title: "My articles",
  robots: { index: false },
};

/** Dashboard › My articles: everything the signed-in author has written, with review status. */
export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="m-0 text-[32px] leading-tight sm:text-[40px]">My articles</h1>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={routes.dashboardSeries} variant="secondary">
            My series
          </ButtonLink>
          <ButtonLink href={routes.write}>Write an article</ButtonLink>
        </div>
      </div>
      <Suspense fallback={<SkeletonCardList label="Loading your articles…" />}>
        <MyArticles searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function filterHref(filter: DashboardFilter): string {
  return filter === "all" ? routes.dashboard : `${routes.dashboard}?status=${filter}`;
}

async function MyArticles({
  searchParams,
}: {
  searchParams: PageProps<"/dashboard">["searchParams"];
}) {
  const params = await searchParams;
  const filter = parseDashboardFilter(params.status);
  const query = new URLSearchParams();
  if (filter !== "all") query.set("status", filter);
  const user = await requireOnboardedUserOrRedirect(
    query.size ? `${routes.dashboard}?${query}` : routes.dashboard,
  );
  const { articles, counts } = await loadDashboard(getDb(), user.id, filter);
  const submitted =
    typeof params.submitted === "string"
      ? articles.find((article) => article.id === params.submitted)
      : undefined;

  if (counts.all === 0) {
    return (
      <Card size="lg" className="flex max-w-2xl flex-col items-start gap-4 p-6 sm:p-8">
        <h2 className="m-0 text-2xl">You haven&apos;t written anything yet</h2>
        <p className="m-0 text-muted">
          Pick a topic you know well, or write a general post. Drafts save as you type, and nothing
          is public until a reviewer approves it.
        </p>
        <ButtonLink href={routes.write}>Start writing</ButtonLink>
      </Card>
    );
  }

  return (
    <>
      {submitted ? (
        <p
          role="status"
          className="m-0 rounded-card border border-border bg-accent-soft px-5 py-4 text-[15px]"
        >
          {submitted.status === "PUBLISHED" ? (
            <>
              Your edit to <strong>{submitted.title || "Untitled"}</strong> was sent for review. The
              published version stays up until it&apos;s approved.
            </>
          ) : (
            <>
              <strong>{submitted.title || "Untitled"}</strong> was sent for review.
            </>
          )}{" "}
          Reviewers&apos; notes will show up here.
        </p>
      ) : null}

      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {(Object.keys(DASHBOARD_FILTERS) as DashboardFilter[])
          .filter((key) => key === "all" || key === filter || counts[key] > 0)
          .map((key) => (
            <TagChip key={key} href={filterHref(key)} selected={key === filter}>
              {DASHBOARD_FILTERS[key].label}
              <span className="ml-1.5 opacity-80">{counts[key]}</span>
            </TagChip>
          ))}
      </nav>

      {articles.length === 0 ? (
        <p className="m-0 text-muted">
          Nothing here.{" "}
          <NextLink
            href={routes.dashboard}
            className="text-accent-text underline underline-offset-4"
          >
            Show all articles
          </NextLink>
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {articles.map((article) => (
            <li key={article.id}>
              <ArticleRow article={article} username={user.username} />
            </li>
          ))}
        </ul>
      )}
      {articles.length === DASHBOARD_LIMIT ? (
        <p className="m-0 text-sm text-muted">
          Showing your {DASHBOARD_LIMIT} most recent articles.
        </p>
      ) : null}
    </>
  );
}

/** What to do with an article from the dashboard. */
function actionLabel(article: DashboardArticle): string {
  switch (article.status) {
    case "DRAFT":
      return "Continue writing";
    case "CHANGES_REQUESTED":
      return "Make changes";
    case "PUBLISHED":
      if (!article.revision) return "Edit";
      return article.revision.status === "PENDING" ? "View" : "Continue editing";
    default:
      return "View";
  }
}

function ArticleRow({ article, username }: { article: DashboardArticle; username: string }) {
  const needsAction =
    article.status === "CHANGES_REQUESTED" || article.revision?.status === "CHANGES_REQUESTED";
  const dates = [
    article.publishedAt ? `Published ${formatDate(article.publishedAt)}` : null,
    article.scheduledFor ? `Goes live ${formatDate(article.scheduledFor)}` : null,
    article.submittedAt && article.status !== "PUBLISHED"
      ? `Submitted ${formatDate(article.submittedAt)}`
      : null,
    `Updated ${formatDate(article.updatedAt)}`,
    `Started ${formatDate(article.createdAt)}`,
  ].filter(Boolean);

  return (
    <Card as="article" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h2 className="m-0 min-w-0 flex-[1_1_320px] text-[22px] leading-snug">
          <NextLink
            href={routes.editArticle(article.id)}
            className="text-text no-underline hover:text-accent-text"
          >
            {article.title || "Untitled"}
          </NextLink>
        </h2>
        <BadgePill tone={needsAction || article.status === "PUBLISHED" ? "accent" : "neutral"}>
          {STATUS_LABELS[article.status]}
        </BadgePill>
      </div>

      <p className="m-0 text-sm text-muted">
        {article.topic ? `${article.topic.track} › ${article.topic.title}` : "General post"}
        {dates.map((date) => (
          <span key={date}> · {date}</span>
        ))}
      </p>

      {article.proposedTags.length > 0 ? (
        <p className="m-0 text-sm text-muted">
          New tags waiting for approval:{" "}
          {article.proposedTags.map((tag, index) => (
            <span key={tag}>
              {index > 0 ? ", " : null}
              <span className="text-text">#{tag}</span>
            </span>
          ))}
        </p>
      ) : null}

      {article.revision ? (
        <p className="m-0 text-sm">
          <strong>{REVISION_STATUS_LABELS[article.revision.status]}</strong>
          <span className="text-muted"> · updated {formatDate(article.revision.updatedAt)}</span>
        </p>
      ) : null}

      {article.highlightedNote ? <ReviewerNote note={article.highlightedNote} /> : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <NextLink
          href={routes.editArticle(article.id)}
          aria-label={`${actionLabel(article)}: ${article.title || "Untitled"}`}
          className="inline-flex min-h-11 items-center font-semibold text-accent-text"
        >
          {actionLabel(article)}
        </NextLink>
        {article.status === "PUBLISHED" ? (
          <NextLink
            href={routes.article(username, article.slug)}
            aria-label={`View live: ${article.title || "Untitled"}`}
            className="inline-flex min-h-11 items-center text-accent-text"
          >
            View live
          </NextLink>
        ) : null}
        {article.notes.length > 0 ? (
          <details className="text-sm">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted">
              Review history ({article.notes.length})
            </summary>
            <ol className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
              {article.notes.map((note) => (
                <li key={note.createdAt}>
                  <ReviewerNote note={note} />
                </li>
              ))}
            </ol>
          </details>
        ) : null}
      </div>
    </Card>
  );
}
