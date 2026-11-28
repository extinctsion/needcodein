// Public URLs in one place, so pages that don't exist yet are easy to find and rename.
export const routes = {
  home: "/",
  search: "/search",
  write: "/write",
  notifications: "/notifications",
  signIn: "/sign-in",
  tag: (slug: string) => `/t/${encodeURIComponent(slug)}`,
  profile: (username: string) => `/@${encodeURIComponent(username)}`,
  terms: "/terms",
  privacy: "/privacy",
  codeOfConduct: "/code-of-conduct",
} as const;

export const GITHUB_URL = "https://github.com/extinctsion/needcodein";
