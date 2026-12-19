import type { Metadata } from "next";
import NextLink from "@/components/ui/next-link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ViewerTrackProgress } from "@/components/track-progress";
import { Card } from "@/components/ui";
import { getTrackPage, trackParams, type TrackPage } from "@/lib/tracks/public";
import { routes } from "@/lib/routes";

// A learning track, at /<track>: its topics in the order admins set, each with its featured
// article. See docs/tracks.md.

type Params = PageProps<"/[track]">["params"];

/** Cache Components needs at least one entry; prerendered as a 404 when the build has no database. */
const PLACEHOLDER = "__none__";

// Addresses not built at deploy render on first visit, awaiting params outside <Suspense> so a
// missing page is a real 404. Netlify renders that visit as a prerender, which fails without this.
export const instant = false;

export async function generateStaticParams() {
  const tracks = await trackParams();
  return tracks.length > 0 ? tracks.map((t) => ({ track: t.track })) : [{ track: PLACEHOLDER }];
}

async function load(params: Params): Promise<TrackPage | null> {
  const { track } = await params;
  if (track === PLACEHOLDER) return null;
  return getTrackPage(track);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const track = await load(params);
  if (!track) return { title: "Track not found", robots: { index: false } };
  const { track: slug } = await params;
  const description = track.description ?? `The ${track.title} learning track on needcode.`;
  return {
    title: track.title,
    description,
    alternates: { canonical: routes.track(slug) },
    openGraph: { title: track.title, description, url: routes.track(slug) },
  };
}

export default async function TrackPageRoute({ params }: { params: Params }) {
  const track = await load(params);
  if (!track) notFound();

  return (
    <main className="mx-auto box-border flex w-full max-w-page flex-col gap-6 px-4 pt-6 pb-18 sm:px-6">
      <header className="flex max-w-3xl flex-col gap-3">
        <p className="m-0 text-[13px] font-semibold tracking-[0.06em] text-muted uppercase">
          Learning track
        </p>
        <h1 className="m-0 text-4xl leading-tight tracking-[-0.01em] sm:text-[46px]">
          {track.title}
        </h1>
        {track.description ? (
          <p className="m-0 text-lg leading-relaxed text-muted">{track.description}</p>
        ) : null}
        <Suspense fallback={null}>
          <ViewerTrackProgress trackId={track.id} />
        </Suspense>
      </header>

      {track.topics.length > 0 ? (
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {track.topics.map((topic, index) => (
            <li key={topic.href}>
              <Card padded={false}>
                <NextLink
                  href={topic.href}
                  className="flex min-h-11 gap-4 p-5 text-text no-underline hover:bg-sunk sm:p-6"
                >
                  <span
                    aria-hidden="true"
                    className="font-mono text-sm leading-7 text-muted tabular-nums"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="flex min-w-0 flex-col gap-1.5">
                    <span className="font-serif text-[23px] leading-snug font-semibold">
                      {topic.title}
                    </span>
                    {topic.summary ? (
                      <span className="text-[15px] leading-normal text-muted">{topic.summary}</span>
                    ) : null}
                    <span className="text-[13px] text-muted">
                      {topic.featured ? (
                        <>
                          <span className="font-semibold text-accent-text">Featured:</span>{" "}
                          {topic.featured.title} · {topic.featured.authorName} ·{" "}
                          {topic.featured.readingMinutes} min read
                        </>
                      ) : (
                        <span className="font-semibold text-accent-text">
                          No featured article yet. Write the first one.
                        </span>
                      )}
                    </span>
                  </span>
                </NextLink>
              </Card>
            </li>
          ))}
        </ol>
      ) : (
        <p className="m-0 text-muted">No topics in this track yet.</p>
      )}
    </main>
  );
}
