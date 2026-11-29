import { describe, expect, it } from "vitest";
import type { ArticlePage } from "@/lib/articles/public";
import { articleImage, articleJsonLd, robotsRules, sitemapEntries } from "./seo";

const base = new URL("https://needcode.in");

const article = {
  href: "/@ada/lru-cache",
  title: "LRU cache </script>",
  description: "Two structures, O(1).",
  coverUrl: null,
  tags: ["caching", "design"],
  publishedAt: "2026-11-01T00:00:00.000Z",
  revisedAt: null,
  author: { username: "ada", name: "Ada" },
} as unknown as ArticlePage;

describe("articleImage", () => {
  it("prefers the cover, else the generated card", () => {
    expect(articleImage(article)).toBe("/api/og/ada/lru-cache");
    expect(articleImage({ ...article, coverUrl: "https://media.example/c.png" })).toBe(
      "https://media.example/c.png",
    );
  });
});

describe("articleJsonLd", () => {
  it("describes the article with absolute URLs", () => {
    const ld = articleJsonLd(article, base);
    expect(ld).toMatchObject({
      "@type": "Article",
      headline: "LRU cache </script>",
      url: "https://needcode.in/@ada/lru-cache",
      image: "https://needcode.in/api/og/ada/lru-cache",
      dateModified: "2026-11-01T00:00:00.000Z",
      keywords: "caching, design",
      author: { "@type": "Person", name: "Ada", url: "https://needcode.in/@ada" },
    });
  });

  it("leaves out the profile link for a deleted user", () => {
    const deleted = { ...article, author: { ...article.author, username: null } };
    expect(articleJsonLd(deleted, base).author.url).toBeUndefined();
  });
});

describe("sitemapEntries", () => {
  it("lists home, legal pages, tracks, topics, articles and profiles", () => {
    const at = new Date("2026-11-02T00:00:00Z");
    const urls = sitemapEntries(
      {
        tracks: [{ slug: "dsa", updatedAt: at, topics: [{ slug: "graphs", updatedAt: at }] }],
        articles: [{ username: "ada", slug: "lru-cache", updatedAt: at }],
        profiles: [{ username: "ada", updatedAt: at }],
      },
      base,
    ).map((e) => e.url);
    expect(urls).toEqual([
      "https://needcode.in/",
      "https://needcode.in/terms",
      "https://needcode.in/privacy",
      "https://needcode.in/code-of-conduct",
      "https://needcode.in/licence",
      "https://needcode.in/dsa",
      "https://needcode.in/dsa/graphs",
      "https://needcode.in/@ada/lru-cache",
      "https://needcode.in/@ada",
    ]);
  });
});

describe("robotsRules", () => {
  it("points at the sitemap and keeps share images crawlable", () => {
    const robots = robotsRules(base);
    expect(robots.sitemap).toBe("https://needcode.in/sitemap.xml");
    expect(robots.rules).toMatchObject({ allow: ["/", "/api/og/"] });
  });
});
