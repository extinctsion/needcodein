import type { Metadata } from "next";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import { ArticleHeader } from "@/components/article/article-header";
import { TableOfContents } from "@/components/article/table-of-contents";
import { AwardIcon } from "@/components/icons";
import { MarkdownBody } from "@/components/markdown";
import { Avatar, BadgePill, Card } from "@/components/ui";
import { getArticlePage, recentArticleParams, type ArticlePage } from "@/lib/articles/public";
import { routes } from "@/lib/routes";
import { OG_IMAGE } from "@/lib/site";

// The public article page, at /@username/slug (rewritten here by next.config.ts). Statically
// generated and cached until the admin app revalidates its tags. See docs/article-page.md.

type Params = PageProps<"/u/[username]/[slug]">["params"];

/**
 * Cache Components needs at least one entry. When the build has no database (CI), this
 * placeholder is prerendered as a 404 without querying anything.
 */
const PLACEHOLDER = "__none__";

export async function generateStaticParams() {
  const recent = await recentArticleParams();
  return recent.length > 0 ? recent : [{ username: PLACEHOLDER, slug: PLACEHOLDER }];
}

async function load(params: Params): Promise<ArticlePage | null> {
  const { username, slug } = await params;
  if (username === PLACEHOLDER) return null;
  return getArticlePage(username, slug);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const article = await load(params);
  if (!article) return { title: "Article not found", robots: { index: false } };
  const description = article.description || `${article.title}, on needcode.`;
  const images = article.coverUrl ? [{ url: article.coverUrl }] : [OG_IMAGE];
  return {
    title: article.title,
    description,
    alternates: { canonical: article.href },
    authors: [{ name: article.author.name }],
    openGraph: {
      type: "article",
      title: article.title,
      description,
      url: article.href,
      publishedTime: article.publishedAt,
      modifiedTime: article.revisedAt ?? undefined,
      authors: [article.author.name],
      tags: article.tags,
      images,
    },
    twitter: { card: "summary_large_image", title: article.title, description, images },
  };
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Awaiting params outside <Suspense>: the first visit to an address waits for the full page,
// so an unknown or unpublished article gets a real 404 status, not a streamed one.
export default async function ArticlePageRoute({ params }: { params: Params }) {
  const article = await load(params);
  if (!article) notFound();
  const { author, topic } = article;

  const authorName = author.username ? (
    <NextLink
      href={routes.profile(author.username)}
      className="font-semibold text-text no-underline hover:underline"
    >
      {author.name}
    </NextLink>
  ) : (
    <span className="font-semibold">{author.name}</span>
  );

  return (
    <main className="mx-auto box-border flex w-full max-w-page flex-wrap items-start gap-6 px-4 pt-6 pb-18 sm:px-6">
      <div className="flex min-w-0 flex-[999_1_640px] flex-col gap-6">
        <article className="overflow-hidden rounded-card-lg border border-border bg-surface">
          {topic?.featured ? (
            <p className="m-0 flex flex-wrap items-center gap-2 bg-accent-soft px-5 py-3 text-sm text-accent-text sm:px-9">
              <AwardIcon size={16} aria-hidden="true" />
              <span>
                <strong>Featured article</strong> for the topic{" "}
                <NextLink
                  href={routes.topic(topic.track.slug, topic.slug)}
                  className="text-accent-text"
                >
                  {topic.title}
                </NextLink>{" "}
                · picked by the needcode team
              </span>
            </p>
          ) : null}

          <div className="flex flex-col gap-6 p-5 sm:p-9">
            <ArticleHeader
              title={article.title}
              coverUrl={article.coverUrl}
              tags={article.tags}
              linkTags
              before={
                topic ? (
                  <nav aria-label="Breadcrumb" className="text-sm text-muted">
                    <NextLink href={routes.track(topic.track.slug)} className="text-muted">
                      {topic.track.title}
                    </NextLink>{" "}
                    ›{" "}
                    <NextLink
                      href={routes.topic(topic.track.slug, topic.slug)}
                      className="text-muted"
                    >
                      {topic.title}
                    </NextLink>
                  </nav>
                ) : null
              }
              after={
                <div className="flex items-center gap-3 border-b border-border pb-5">
                  <Avatar name={author.name} src={author.avatarUrl} size="lg" />
                  <div className="flex flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2">
                      {authorName}
                      {author.isFeaturedAuthor ? (
                        <span className="rounded-full border border-accent-text px-2 py-0.5 text-xs font-semibold text-accent-text">
                          Featured Author
                        </span>
                      ) : null}
                    </span>
                    <span className="text-[13px] text-muted">
                      Posted{" "}
                      <time dateTime={article.publishedAt}>{formatDate(article.publishedAt)}</time>
                      {article.revisedAt ? (
                        <>
                          {" "}
                          · Updated{" "}
                          <time dateTime={article.revisedAt}>{formatDate(article.revisedAt)}</time>
                        </>
                      ) : null}{" "}
                      · {article.readingMinutes} min read
                    </span>
                  </div>
                </div>
              }
            />

            <MarkdownBody html={article.html} hasMermaid={article.hasMermaid} />

            <footer className="border-t border-border pt-5 text-[13px] leading-relaxed text-muted">
              Text by {author.name}, licensed under{" "}
              <a
                href="https://creativecommons.org/licenses/by-sa/4.0/"
                rel="license noopener noreferrer"
                target="_blank"
                className="text-accent-text"
              >
                CC BY-SA 4.0
              </a>
              . You may share and adapt it with credit to the author, under the same licence.
            </footer>
          </div>
        </article>

        {topic ? (
          <section aria-labelledby="other-approaches" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="other-approaches" className="m-0 text-2xl font-semibold">
                Other approaches to {topic.title}
              </h2>
              <NextLink
                href={`${routes.write}?topic=${encodeURIComponent(topic.id)}`}
                className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent-text"
              >
                Submit your approach
              </NextLink>
            </div>
            {article.otherApproaches.length > 0 ? (
              <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
                {article.otherApproaches.map((other) => (
                  <li key={other.href} className="flex min-w-0 flex-[1_1_260px]">
                    <NextLink
                      href={other.href}
                      className="flex w-full flex-col gap-1.5 rounded-card border border-border bg-surface p-[18px] no-underline hover:border-muted"
                    >
                      <span className="font-serif text-lg leading-snug font-semibold text-text">
                        {other.title}
                      </span>
                      <span className="text-[13px] text-muted">
                        {other.authorName} · {other.readingMinutes} min read · {other.reactions}{" "}
                        {other.reactions === 1 ? "reaction" : "reactions"}
                      </span>
                    </NextLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-muted">
                No other approaches yet. Think you can explain it differently? Write one.
              </p>
            )}
          </section>
        ) : null}
      </div>

      <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4 lg:sticky lg:top-4">
        <Card as="section" aria-label="About the author" className="flex flex-col gap-3 p-5">
          <div className="flex items-center gap-3">
            <Avatar name={author.name} src={author.avatarUrl} size="lg" />
            <div className="min-w-0">
              {authorName}
              {author.location ? (
                <div className="text-[13px] text-muted">{author.location}</div>
              ) : null}
            </div>
          </div>
          {author.bio ? (
            <p className="m-0 text-sm leading-normal text-muted">{author.bio}</p>
          ) : null}
          {author.badges.length > 0 ? (
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Badges">
              {author.badges.map((badge) => (
                <li key={badge.slug}>
                  <BadgePill tone={badge.slug === "featured-author" ? "accent" : "neutral"}>
                    {badge.name}
                    {badge.count > 1 ? ` ×${badge.count}` : ""}
                  </BadgePill>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        {article.headings.filter((h) => h.depth <= 3).length > 1 ? (
          <Card padded={false} className="p-5">
            <TableOfContents headings={article.headings} />
          </Card>
        ) : null}

        {article.nextInTrack ? (
          <Card as="section" aria-labelledby="next-in-track" className="flex flex-col gap-2 p-5">
            <h2
              id="next-in-track"
              className="m-0 font-sans text-[13px] font-semibold tracking-[0.06em] text-muted uppercase"
            >
              Next in {article.nextInTrack.trackTitle}
            </h2>
            <NextLink
              href={article.nextInTrack.href}
              className="inline-flex min-h-11 items-center font-serif text-lg font-semibold text-text no-underline hover:underline"
            >
              {article.nextInTrack.topicTitle} →
            </NextLink>
          </Card>
        ) : null}
      </aside>
    </main>
  );
}
