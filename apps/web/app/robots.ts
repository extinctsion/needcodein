import type { MetadataRoute } from "next";
import { robotsRules } from "@/lib/seo";
import { siteUrl } from "@/lib/site";

// /robots.txt. See docs/seo.md.
export default function robots(): MetadataRoute.Robots {
  return robotsRules(siteUrl());
}
