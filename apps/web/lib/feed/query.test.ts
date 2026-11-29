import { describe, expect, it } from "vitest";
import { MAX_PAGE, feedHref, parseFeedQuery } from "./query";

describe("parseFeedQuery", () => {
  it("defaults to Relevant, this week, all tags, page 1", () => {
    expect(parseFeedQuery({})).toEqual({ sort: "relevant", period: "week", tag: null, page: 1 });
  });

  it("reads valid values", () => {
    expect(parseFeedQuery({ sort: "top", period: "all", tag: "DSA", page: "3" })).toEqual({
      sort: "top",
      period: "all",
      tag: "dsa",
      page: 3,
    });
  });

  it("ignores junk", () => {
    expect(parseFeedQuery({ sort: "hot", period: "year", tag: "<script>", page: "-4" })).toEqual({
      sort: "relevant",
      period: "week",
      tag: null,
      page: 1,
    });
    expect(parseFeedQuery({ page: "999" }).page).toBe(MAX_PAGE);
    expect(parseFeedQuery({ sort: ["latest", "top"] }).sort).toBe("latest");
    expect(parseFeedQuery({ sort: "following" }).sort).toBe("following");
  });
});

describe("feedHref", () => {
  it("leaves out defaults", () => {
    expect(feedHref({ sort: "relevant", period: "week", tag: null, page: 1 })).toBe("/");
  });

  it("keeps period only for Top", () => {
    expect(feedHref({ sort: "latest", period: "all" })).toBe("/?sort=latest");
    expect(feedHref({ sort: "top", period: "month", tag: "dsa", page: 2 }, "item-21")).toBe(
      "/?sort=top&period=month&tag=dsa&page=2#item-21",
    );
  });

  it("round-trips through parseFeedQuery", () => {
    const query = { sort: "top", period: "all", tag: "graphs", page: 4 } as const;
    const params = Object.fromEntries(new URL(feedHref(query), "https://x").searchParams);
    expect(parseFeedQuery(params)).toEqual(query);
  });
});
