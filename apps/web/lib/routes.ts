// Public URLs in one place, so pages that don't exist yet are easy to find and rename.
export const routes = {
  home: "/",
  search: "/search",
  write: "/write",
  editArticle: (id: string) => `/write/${encodeURIComponent(id)}`,
  dashboard: "/dashboard",
  /** Dashboard › Series: the author groups their published articles (#38). */
  dashboardSeries: "/dashboard/series",
  settings: "/settings",
  dashboardSubmitted: (id: string) => `/dashboard?submitted=${encodeURIComponent(id)}`,
  notifications: "/notifications",
  signIn: "/sign-in",
  onboarding: "/onboarding",
  /** The home feed filtered to a tag. */
  tag: (slug: string) => `/?tag=${encodeURIComponent(slug)}`,
  /** A public profile. Served by app/u/[username] through a rewrite in next.config.ts. */
  profile: (username: string) => `/@${encodeURIComponent(username)}`,
  /** A published article. Served by app/u/[username]/[slug] through a rewrite in next.config.ts. */
  article: (username: string, slug: string) =>
    `/@${encodeURIComponent(username)}/${encodeURIComponent(slug)}`,
  /** Track and topic pages (#19). A topic's page shows its featured article. */
  track: (slug: string) => `/${encodeURIComponent(slug)}`,
  topic: (track: string, topic: string) =>
    `/${encodeURIComponent(track)}/${encodeURIComponent(topic)}`,
  terms: "/terms",
  privacy: "/privacy",
  codeOfConduct: "/code-of-conduct",
  licence: "/licence",
} as const;

/** The onboarding page, coming back to `next` (a path on this site) once a username is chosen. */
export function onboardingPath(next = "/"): string {
  return next === "/" ? routes.onboarding : `${routes.onboarding}?next=${encodeURIComponent(next)}`;
}

export const GITHUB_URL = "https://github.com/extinctsion/needcodein";
