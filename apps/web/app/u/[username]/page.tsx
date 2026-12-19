import type { Metadata } from "next";
import NextLink from "@/components/ui/next-link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@needcode/db";
import { Follow } from "@/components/follow";
import { AwardIcon } from "@/components/icons";
import { ProgressBar } from "@/components/track-progress";
import { Avatar, BadgePill, ButtonLink, Card, SkeletonCardList } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/server";
import { cn } from "@/lib/cn";
import {
  getProfile,
  getProfileComments,
  getProfilePosts,
  loadBookmarks,
  type Profile,
  type ProfileBadge,
  type ProfilePost,
} from "@/lib/profile/public";
import { routes } from "@/lib/routes";
import { trackProgress } from "@/lib/tracks/progress";

// The public profile, at /@username (rewritten here by next.config.ts). Header and badges are
// cached; the tabs stream in because Bookmarks depends on who is looking. See docs/profile.md.

type Params = PageProps<"/u/[username]">["params"];
type SearchParams = PageProps<"/u/[username]">["searchParams"];

/** Cache Components needs at least one entry; other usernames render on their first visit. */
const PLACEHOLDER = "__none__";

// Addresses not built at deploy render on first visit, awaiting params outside <Suspense> so a
// missing page is a real 404. Netlify renders that visit as a prerender, which fails without this.
export const instant = false;

export async function generateStaticParams() {
  return [{ username: PLACEHOLDER }];
}

async function load(params: Params): Promise<Profile | null> {
  const { username } = await params;
  if (username === PLACEHOLDER) return null;
  return getProfile(username);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const profile = await load(params);
  if (!profile) return { title: "Profile not found", robots: { index: false } };
  const href = routes.profile(profile.username);
  const description = profile.bio ?? `Articles by ${profile.name} on needcode.`;
  return {
    title: `${profile.name} (@${profile.username})`,
    description,
    alternates: { canonical: href },
    openGraph: { type: "profile", title: profile.name, description, url: href },
  };
}

// Awaiting params outside <Suspense>, as on the article page: unknown users get a real 404.
export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const profile = await load(params);
  if (!profile) notFound();

  return (
    <main className="flex-1">
      <div aria-hidden="true" className="h-[120px] border-b border-border bg-sunk" />
      <div className="mx-auto -mt-16 box-border flex w-full max-w-[1000px] flex-col gap-6 px-4 pb-16 sm:px-6">
        <ProfileHeader profile={profile} />
        {profile.badges.length > 0 ? <Badges badges={profile.badges} /> : null}
        <Suspense fallback={null}>
          <LearningProgress profile={profile} />
        </Suspense>
        <Suspense fallback={<SkeletonCardList label="Loading posts…" />}>
          <ProfileTabs profile={profile} searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

function formatDate(iso: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(iso).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
}

function ProfileHeader({ profile }: { profile: Profile }) {
  const stats = [
    { label: "Articles", value: profile.stats.articles },
    { label: "Featured", value: profile.stats.featured },
    { label: "Reactions", value: profile.stats.reactions },
    { label: "Followers", value: profile.stats.followers },
  ];
  return (
    <Card
      size="lg"
      as="section"
      aria-labelledby="profile-name"
      // The avatar overlaps the top edge, so this card must not clip.
      className="flex flex-col items-center gap-3 overflow-visible! text-center"
    >
      <Avatar
        name={profile.name}
        src={profile.avatarUrl}
        size="xl"
        tone="accent"
        className="-mt-20 border-4 border-surface"
      />
      <h1 id="profile-name" className="m-0 text-[28px] leading-tight sm:text-[34px]">
        {profile.name}
      </h1>
      <p className="m-0 text-sm text-muted">@{profile.username}</p>
      {profile.bio ? (
        <p className="m-0 max-w-[560px] text-base leading-normal text-muted">{profile.bio}</p>
      ) : null}
      <ul className="m-0 flex list-none flex-wrap justify-center gap-x-5 gap-y-2 p-0 text-sm text-muted">
        {profile.location ? <li>{profile.location}</li> : null}
        <li>
          Joined{" "}
          <time dateTime={profile.joinedAt}>
            {formatDate(profile.joinedAt, { month: "long", year: "numeric" })}
          </time>
        </li>
        {profile.links.map((link) => (
          <li key={link.href}>
            <a
              href={link.href}
              rel="me nofollow ugc noopener"
              className="text-accent-text underline underline-offset-4"
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>
      <Suspense fallback={null}>
        <ProfileActions profile={profile} />
      </Suspense>
      <dl className="m-0 mt-2 flex w-full flex-wrap justify-center gap-3">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="flex max-w-[200px] flex-[1_1_140px] flex-col-reverse rounded-xl bg-sunk p-3.5"
          >
            <dt className="text-[13px] text-muted">{stat.label}</dt>
            <dd className="m-0 text-2xl font-bold" title={String(stat.value)}>
              {compact.format(stat.value)}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** "Edit profile" for the profile's owner, Follow for everyone else. */
async function ProfileActions({ profile }: { profile: Profile }) {
  const viewer = await getCurrentUser().catch(() => null);
  if (viewer?.id === profile.id) {
    return (
      <ButtonLink href={routes.settings} variant="secondary">
        Edit profile
      </ButtonLink>
    );
  }
  return (
    <Follow
      viewer={viewer}
      target={{ kind: "user", id: profile.id }}
      name={profile.name}
      returnTo={routes.profile(profile.username)}
    />
  );
}

/** Track progress, shown only to the profile's owner, like bookmarks. Checked on the server. */
async function LearningProgress({ profile }: { profile: Profile }) {
  const viewer = await getCurrentUser().catch(() => null);
  if (viewer?.id !== profile.id) return null;
  const tracks = await trackProgress(getDb(), profile.id);
  if (tracks.length === 0) return null;
  return (
    <Card size="lg" as="section" aria-labelledby="progress-heading" className="flex flex-col gap-3">
      <h2 id="progress-heading" className="m-0 text-2xl">
        Learning progress
      </h2>
      <p className="m-0 text-sm text-muted">Only you can see this.</p>
      {tracks.map((track) => (
        <ProgressBar key={track.href} summary={track} linked />
      ))}
    </Card>
  );
}

function Badges({ badges }: { badges: ProfileBadge[] }) {
  return (
    <Card size="lg" as="section" aria-labelledby="badges-heading">
      <h2 id="badges-heading" className="m-0 mb-4 text-2xl">
        Badges
      </h2>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3.5 p-0">
        {badges.map((badge) => {
          const earned = badge.count > 0;
          const featured = earned && badge.slug === "featured-author";
          return (
            <li
              key={badge.slug}
              className={cn(
                "flex flex-col items-center gap-2 rounded-card border p-[18px] text-center",
                featured ? "border-accent bg-accent-soft" : "border-border bg-surface",
                // Not the whole card: faded text would fail 4.5:1 contrast.
                !earned && "border-dashed",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-12 items-center justify-center rounded-full",
                  featured ? "bg-accent text-on-accent" : "bg-sunk text-text",
                  !earned && "opacity-60",
                )}
              >
                <AwardIcon size={24} />
              </span>
              <h3 className="m-0 font-sans text-[15px] font-semibold">
                {badge.name}
                {badge.count > 1 ? ` ×${badge.count}` : ""}
                {earned ? null : <span className="sr-only"> (not earned yet)</span>}
              </h3>
              <p className="m-0 text-[13px] leading-[1.45] text-muted">{badge.description}</p>
              {badge.articles.length > 0 ? (
                <ul className="m-0 flex list-none flex-col p-0 text-[13px]">
                  {badge.articles.map((article) => (
                    <li key={article.href}>
                      <NextLink
                        href={article.href}
                        className="inline-flex min-h-11 items-center text-accent-text"
                      >
                        {article.title}
                      </NextLink>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const TABS = { posts: "Posts", comments: "Comments", bookmarks: "Bookmarks" } as const;
type Tab = keyof typeof TABS;

async function ProfileTabs({
  profile,
  searchParams,
}: {
  profile: Profile;
  searchParams: SearchParams;
}) {
  const [{ tab: requested }, viewer] = await Promise.all([
    searchParams,
    getCurrentUser().catch(() => null),
  ]);
  // Bookmarks are private: checked here, on the server, and never cached.
  const isOwner = viewer?.id === profile.id;
  const tabs = (Object.keys(TABS) as Tab[]).filter((key) => key !== "bookmarks" || isOwner);
  const tab = tabs.find((key) => key === requested) ?? "posts";
  const base = routes.profile(profile.username);

  return (
    <section aria-label="Activity" className="flex flex-col gap-3">
      <nav aria-label="Profile sections" className="flex gap-1 border-b border-border">
        {tabs.map((key) => (
          <NextLink
            key={key}
            href={key === "posts" ? base : `${base}?tab=${key}`}
            scroll={false}
            aria-current={key === tab ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex min-h-11 items-center border-b-2 px-3.5 no-underline",
              key === tab
                ? "border-accent font-semibold text-text"
                : "border-transparent text-muted hover:text-text",
            )}
          >
            {TABS[key]}
          </NextLink>
        ))}
      </nav>
      {tab === "comments" ? (
        <CommentList profile={profile} />
      ) : tab === "bookmarks" ? (
        <PostList
          posts={await loadBookmarks(getDb(), profile.id)}
          empty="Nothing bookmarked yet. Use the bookmark button on an article to save it here."
        />
      ) : (
        <PostList
          posts={await getProfilePosts(profile.id, profile.username)}
          empty={
            isOwner
              ? "You haven't published anything yet."
              : `${profile.name} hasn't published anything yet.`
          }
        />
      )}
    </section>
  );
}

function PostList({ posts, empty }: { posts: ProfilePost[]; empty: string }) {
  if (posts.length === 0) return <p className="m-0 py-4 text-muted">{empty}</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {posts.map((post) => (
        <li key={post.id}>
          <Card as="article" className="flex flex-col gap-2 px-6 py-5">
            {post.featuredTopic ? (
              <BadgePill tone="accent" className="self-start">
                Featured · {post.featuredTopic}
              </BadgePill>
            ) : null}
            <h3 className="m-0 text-[22px] leading-snug">
              <NextLink href={post.href} className="text-text no-underline hover:underline">
                {post.title}
              </NextLink>
            </h3>
            <p className="m-0 text-sm text-muted">
              <time dateTime={post.publishedAt}>
                {formatDate(post.publishedAt, { day: "numeric", month: "short", year: "numeric" })}
              </time>{" "}
              · {post.reactions} {post.reactions === 1 ? "reaction" : "reactions"} · {post.comments}{" "}
              {post.comments === 1 ? "comment" : "comments"}
            </p>
          </Card>
        </li>
      ))}
    </ul>
  );
}

async function CommentList({ profile }: { profile: Profile }) {
  const comments = await getProfileComments(profile.id);
  if (comments.length === 0) {
    return <p className="m-0 py-4 text-muted">{profile.name} hasn&apos;t commented yet.</p>;
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {comments.map((comment) => (
        <li key={comment.id}>
          <Card as="article" className="flex flex-col gap-2 px-6 py-5">
            <p className="m-0 text-sm text-muted">
              On{" "}
              <NextLink
                href={`${comment.article.href}#comments`}
                className="text-accent-text underline underline-offset-4"
              >
                {comment.article.title}
              </NextLink>{" "}
              ·{" "}
              <time dateTime={comment.createdAt}>
                {formatDate(comment.createdAt, { day: "numeric", month: "short", year: "numeric" })}
              </time>
            </p>
            {/* Plain text: comments are Markdown-lite, and a preview doesn't need the formatting. */}
            <p className="m-0 line-clamp-3 text-[15px] whitespace-pre-line">{comment.body}</p>
          </Card>
        </li>
      ))}
    </ul>
  );
}
