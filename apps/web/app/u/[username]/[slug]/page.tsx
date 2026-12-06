import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleView, articleMetadata } from "@/components/article/article-view";
import { getArticlePage, recentArticleParams, type ArticlePage } from "@/lib/articles/public";

// The public article page, at /@username/slug (rewritten here by next.config.ts). Statically
// generated and cached until the admin app revalidates its tags. See docs/article-page.md.

type Params = PageProps<"/u/[username]/[slug]">["params"];

/**
 * Cache Components needs at least one entry. When the build has no database (CI), this
 * placeholder is prerendered as a 404 without querying anything.
 */
const PLACEHOLDER = "__none__";

// Addresses not built at deploy render on first visit, awaiting params outside <Suspense> so a
// missing page is a real 404. Netlify renders that visit as a prerender, which fails without this.
export const instant = false;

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
  return articleMetadata(await load(params));
}

// Awaiting params outside <Suspense>: the first visit to an address waits for the full page,
// so an unknown or unpublished article gets a real 404 status, not a streamed one.
export default async function ArticlePageRoute({ params }: { params: Params }) {
  const article = await load(params);
  if (!article) notFound();
  return <ArticleView article={article} />;
}
