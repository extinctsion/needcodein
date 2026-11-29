import type { MetadataRoute } from "next";
import { getSitemapData, sitemapEntries } from "@/lib/seo";
import { siteUrl } from "@/lib/site";

// /sitemap.xml: home, tracks, topics, published articles and their authors. See docs/seo.md.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapEntries(await getSitemapData(), siteUrl());
}
