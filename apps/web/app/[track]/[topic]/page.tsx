import type { Metadata } from "next";
import NextLink from "@/components/ui/next-link";
import { notFound } from "next/navigation";
import { ArticleCardList, ArticleView, articleMetadata } from "@/components/article/article-view";
import { ButtonLink, Card } from "@/components/ui";
import { getArticlePage, type ArticlePage } from "@/lib/articles/public";
import { getTopicPage, trackParams, type TopicPage } from "@/lib/tracks/public";
import { routes } from "@/lib/routes";

// A topic, at /<track>/<topic>. The address is stable: it always shows the topic's featured
// article. A topic without one lists its other articles and asks for the first. See docs/tracks.md.

type Params = PageProps<"/[track]/[topic]">["params"];

/** Cache Components needs at least one entry; prerendered as a 404 when the build has no database. */
const PLACEHOLDER = "__none__";

// Addresses not built at deploy render on first visit, awaiting params outside <Suspense> so a
// missing page is a real 404. Netlify renders that visit as a prerender, which fails without this.
export const instant = false;

export async function generateStaticParams() {
  const params = (await trackParams()).flatMap((t) =>
    t.topics.map((topic) => ({ track: t.track, topic })),
  );
  return params.length > 0 ? params : [{ track: PLACEHOLDER, topic: PLACEHOLDER }];
}

type Loaded =
  | { kind: "article"; topic: TopicPage; article: ArticlePage }
  | { kind: "topic"; topic: TopicPage }
  | null;

async function load(params: Params): Promise<Loaded> {
  const { track, topic: slug } = await params;
  if (track === PLACEHOLDER) return null;
  const topic = await getTopicPage(track, slug);
  if (!topic) return null;
  if (!topic.featured) return { kind: "topic", topic };
  const article = await getArticlePage(topic.featured.username, topic.featured.slug);
  return article ? { kind: "article", topic, article } : { kind: "topic", topic };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const page = await load(params);
  // The featured article keeps /@username/slug as its canonical address, so it is indexed once.
  if (page?.kind === "article") return articleMetadata(page.article);
  if (!page) return { title: "Topic not found", robots: { index: false } };
  const { topic } = page;
  const description = topic.summary ?? `${topic.title}, in the ${topic.track.title} track.`;
  return {
    title: topic.title,
    description,
    alternates: { canonical: topic.href },
    openGraph: { title: topic.title, description, url: topic.href },
  };
}

export default async function TopicPageRoute({ params }: { params: Params }) {
  const page = await load(params);
  if (!page) notFound();
  if (page.kind === "article") return <ArticleView article={page.article} />;

  const { topic } = page;
  const write = `${routes.write}?topic=${encodeURIComponent(topic.id)}`;
  return (
    <main className="mx-auto box-border flex w-full max-w-page flex-col gap-6 px-4 pt-6 pb-18 sm:px-6">
      <header className="flex max-w-3xl flex-col gap-3">
        <nav aria-label="Breadcrumb" className="text-sm text-muted">
          <NextLink href={routes.track(topic.track.slug)} className="text-muted">
            {topic.track.title}
          </NextLink>{" "}
          › <span aria-current="page">{topic.title}</span>
        </nav>
        <h1 className="m-0 text-4xl leading-tight tracking-[-0.01em] sm:text-[46px]">
          {topic.title}
        </h1>
        {topic.summary ? (
          <p className="m-0 text-lg leading-relaxed text-muted">{topic.summary}</p>
        ) : null}
      </header>

      <Card
        as="section"
        aria-labelledby="write-first"
        className="flex max-w-3xl flex-col gap-3 p-6"
      >
        <h2 id="write-first" className="m-0 text-2xl font-semibold">
          Write the first article
        </h2>
        <p className="m-0 text-muted">
          This topic has no featured article yet. Explain it well and yours could be the one readers
          see here.
        </p>
        <div>
          <ButtonLink href={write}>Write about {topic.title}</ButtonLink>
        </div>
      </Card>

      {topic.alternatives.length > 0 ? (
        <section aria-labelledby="approaches" className="flex flex-col gap-3">
          <h2 id="approaches" className="m-0 text-2xl font-semibold">
            Approaches so far
          </h2>
          <ArticleCardList articles={topic.alternatives} />
        </section>
      ) : null}
    </main>
  );
}
