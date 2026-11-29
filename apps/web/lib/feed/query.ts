import { routes } from "@/lib/routes";

// The home feed's URL: /?sort=top&period=week&tag=dsa&page=2. Everything is optional; unknown
// values fall back to the defaults, so a hand-edited URL never errors.

/** "following" is per reader: articles by followed authors or with followed tags, newest first. */
export const FEED_SORTS = ["relevant", "latest", "top", "following"] as const;
export type FeedSort = (typeof FEED_SORTS)[number];

export const TOP_PERIODS = ["week", "month", "all"] as const;
export type TopPeriod = (typeof TOP_PERIODS)[number];

/** Articles per "Load more". */
export const PAGE_SIZE = 20;
/** "Load more" re-renders every page so far (it works without JavaScript); this caps the work. */
export const MAX_PAGE = 10;

export type FeedQuery = { sort: FeedSort; period: TopPeriod; tag: string | null; page: number };

type Params = Record<string, string | string[] | undefined>;

const TAG_PATTERN = /^[a-z0-9][a-z0-9-]{0,49}$/;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function oneOf<T extends string>(list: readonly T[], value: string | undefined, fallback: T): T {
  return list.includes(value as T) ? (value as T) : fallback;
}

export function parseFeedQuery(params: Params): FeedQuery {
  const tag = one(params.tag)?.toLowerCase();
  const page = Number.parseInt(one(params.page) ?? "", 10);
  return {
    sort: oneOf(FEED_SORTS, one(params.sort), "relevant"),
    period: oneOf(TOP_PERIODS, one(params.period), "week"),
    tag: tag && TAG_PATTERN.test(tag) ? tag : null,
    page: Number.isFinite(page) ? Math.min(Math.max(page, 1), MAX_PAGE) : 1,
  };
}

/** The feed URL for `query`, leaving out defaults so the plain home page stays at "/". */
export function feedHref(query: Partial<FeedQuery>, hash?: string): string {
  const params = new URLSearchParams();
  if (query.sort && query.sort !== "relevant") params.set("sort", query.sort);
  if (query.sort === "top" && query.period && query.period !== "week") {
    params.set("period", query.period);
  }
  if (query.tag) params.set("tag", query.tag);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return `${routes.home}${search ? `?${search}` : ""}${hash ? `#${hash}` : ""}`;
}
