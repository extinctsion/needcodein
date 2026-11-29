import { cacheLife, cacheTag } from "next/cache";
import { FEATURED_AUTHOR_BADGE, getDb, type PrismaClient } from "@needcode/db";
import { articleTags } from "@/lib/articles/public";
import { routes } from "@/lib/routes";

// The public profile at /@username. Header, stats and badges are cached for minutes under the
// user's tag, so a settings save or an admin action shows at once. See docs/profile.md.

export const profileTags = {
  /** An address, so a page cached as "not found" updates when the username is claimed. */
  path: (username: string) => `profile-path:${username.toLowerCase()}`,
} as const;

export type ProfileLink = { label: string; href: string };

export type ProfileBadge = {
  slug: string;
  name: string;
  description: string;
  /** Times earned; 0 when not earned yet. */
  count: number;
  /** Articles that earned it (Featured Author), newest first. Only published ones link. */
  articles: { title: string; href: string }[];
};

export type Profile = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string | null;
  bio: string | null;
  location: string | null;
  links: ProfileLink[];
  joinedAt: string;
  stats: { articles: number; featured: number; reactions: number; followers: number };
  /** Every badge there is: earned ones first, the rest greyed out, as in the design. */
  badges: ProfileBadge[];
};

export type ProfilePost = {
  id: string;
  title: string;
  href: string;
  publishedAt: string;
  reactions: number;
  comments: number;
  /** Set when this is a topic's featured article. */
  featuredTopic: string | null;
};

export type ProfileComment = {
  id: string;
  body: string;
  createdAt: string;
  article: { title: string; href: string };
};

/** Tabs list at most this many items. */
export const PROFILE_LIST_LIMIT = 30;

/** "https://github.com/ada" → "github.com/ada", for link text. */
export function linkLabel(url: string): string {
  try {
    const { host, pathname } = new URL(url);
    return (host.replace(/^www\./, "") + pathname).replace(/\/$/, "");
  } catch {
    return url;
  }
}

export async function getProfile(username: string): Promise<Profile | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(profileTags.path(username));
  return loadProfile(getDb(), username);
}

/** The uncached query behind `getProfile`, for tests. Deleted and banned users have no profile. */
export async function loadProfile(
  db: PrismaClient,
  username: string,
  tag: (...tags: string[]) => void = cacheTag,
): Promise<Profile | null> {
  const user = await db.user.findFirst({
    where: { username: username.toLowerCase(), deletedAt: null, bannedAt: null },
    select: {
      id: true,
      username: true,
      name: true,
      avatarUrl: true,
      bio: true,
      location: true,
      websiteUrl: true,
      githubUrl: true,
      linkedinUrl: true,
      createdAt: true,
      _count: { select: { followers: true } },
    },
  });
  if (!user?.username) return null;
  tag(articleTags.user(user.id));

  const published = { authorId: user.id, status: "PUBLISHED" as const };
  const [articles, featured, reactions, allBadges, awards] = await Promise.all([
    db.article.count({ where: published }),
    db.article.count({ where: { ...published, featuredIn: { isNot: null } } }),
    db.reaction.count({ where: { article: published } }),
    db.badge.findMany({ orderBy: { createdAt: "asc" } }),
    db.userBadge.findMany({
      where: { userId: user.id },
      orderBy: { awardedAt: "desc" },
      select: {
        badgeId: true,
        article: {
          select: { title: true, slug: true, status: true, author: { select: { username: true } } },
        },
      },
    }),
  ]);

  const badges: ProfileBadge[] = allBadges.map((badge) => {
    const earned = awards.filter((award) => award.badgeId === badge.id);
    return {
      slug: badge.slug,
      name: badge.name,
      description: badge.description,
      count: earned.length,
      articles: earned.flatMap(({ article }) =>
        article?.status === "PUBLISHED" && article.author.username
          ? [{ title: article.title, href: routes.article(article.author.username, article.slug) }]
          : [],
      ),
    };
  });
  // Earned first, Featured Author leading; the stable sort keeps the admins' order otherwise.
  badges.sort(
    (a, b) =>
      Number(b.count > 0) - Number(a.count > 0) ||
      Number(b.slug === FEATURED_AUTHOR_BADGE) - Number(a.slug === FEATURED_AUTHOR_BADGE),
  );

  const links: ProfileLink[] = [user.githubUrl, user.linkedinUrl, user.websiteUrl]
    .filter((url): url is string => !!url)
    .map((href) => ({ href, label: linkLabel(href) }));

  return {
    id: user.id,
    username: user.username,
    name: user.name || `@${user.username}`,
    avatarUrl: user.avatarUrl,
    bio: user.bio,
    location: user.location,
    links,
    joinedAt: user.createdAt.toISOString(),
    stats: { articles, featured, reactions, followers: user._count.followers },
    badges,
  };
}

const postSelect = {
  id: true,
  title: true,
  slug: true,
  publishedAt: true,
  createdAt: true,
  author: { select: { username: true } },
  featuredIn: { select: { title: true } },
  _count: { select: { reactions: true, comments: { where: { hiddenAt: null, deletedAt: null } } } },
} as const;

type PostRow = {
  id: string;
  title: string;
  slug: string;
  publishedAt: Date | null;
  createdAt: Date;
  author: { username: string | null };
  featuredIn: { title: string } | null;
  _count: { reactions: number; comments: number };
};

function toPost(row: PostRow, username: string): ProfilePost {
  return {
    id: row.id,
    title: row.title,
    href: routes.article(row.author.username ?? username, row.slug),
    publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
    reactions: row._count.reactions,
    comments: row._count.comments,
    featuredTopic: row.featuredIn?.title ?? null,
  };
}

/** Published articles, featured ones first, then newest. */
export async function getProfilePosts(userId: string, username: string): Promise<ProfilePost[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(articleTags.user(userId), articleTags.feed);
  return loadProfilePosts(getDb(), userId, username);
}

export async function loadProfilePosts(
  db: PrismaClient,
  userId: string,
  username: string,
): Promise<ProfilePost[]> {
  const rows = await db.article.findMany({
    where: { authorId: userId, status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    take: PROFILE_LIST_LIMIT,
    select: postSelect,
  });
  return rows
    .map((row) => toPost(row, username))
    .sort((a, b) => Number(!!b.featuredTopic) - Number(!!a.featuredTopic));
}

/** Visible comments on published articles, newest first. */
export async function getProfileComments(userId: string): Promise<ProfileComment[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(articleTags.user(userId));
  return loadProfileComments(getDb(), userId);
}

export async function loadProfileComments(
  db: PrismaClient,
  userId: string,
): Promise<ProfileComment[]> {
  const rows = await db.comment.findMany({
    where: {
      authorId: userId,
      hiddenAt: null,
      deletedAt: null,
      article: { status: "PUBLISHED", author: { username: { not: null } } },
    },
    orderBy: { createdAt: "desc" },
    take: PROFILE_LIST_LIMIT,
    select: {
      id: true,
      body: true,
      createdAt: true,
      article: { select: { title: true, slug: true, author: { select: { username: true } } } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    article: {
      title: row.article.title,
      href: routes.article(row.article.author.username!, row.article.slug),
    },
  }));
}

/**
 * The user's bookmarked published articles, newest bookmark first. Private: never cached, and
 * the caller must check the viewer is `userId` on the server.
 */
export async function loadBookmarks(db: PrismaClient, userId: string): Promise<ProfilePost[]> {
  const rows = await db.bookmark.findMany({
    where: { userId, article: { status: "PUBLISHED", author: { username: { not: null } } } },
    orderBy: { createdAt: "desc" },
    take: PROFILE_LIST_LIMIT,
    select: { article: { select: postSelect } },
  });
  return rows.map((row) => toPost(row.article, row.article.author.username!));
}
