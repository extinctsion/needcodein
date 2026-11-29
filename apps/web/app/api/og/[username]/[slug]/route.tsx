import { ImageResponse } from "next/og";
import { getArticlePage } from "@/lib/articles/public";
import { SITE_NAME } from "@/lib/site";

// The share card for an article without a cover (1200×630), linked from its Open Graph tags and
// JSON-LD by articleImage(). See docs/seo.md.
// shortcut: uses next/og's bundled sans font, not Source Serif 4; load the font file if the card
// should match the article headings.

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/og/[username]/[slug]">,
) {
  const { username, slug } = await params;
  const article = await getArticlePage(username, slug);
  if (!article) return new Response("Not found", { status: 404 });

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 80px",
        background: "#FAF9F5",
        color: "#141413",
        borderTop: "16px solid #B5532F",
      }}
    >
      <div style={{ display: "flex", fontSize: 32, fontWeight: 700, color: "#B5532F" }}>
        {SITE_NAME}
      </div>
      <div
        style={{
          display: "block",
          fontSize: 68,
          fontWeight: 700,
          lineHeight: 1.15,
          letterSpacing: "-0.01em",
          lineClamp: 3,
        }}
      >
        {article.title}
      </div>
      <div style={{ display: "flex", gap: 16, fontSize: 30, color: "#5E5D59" }}>
        <span>{article.author.name}</span>
        <span>·</span>
        <span>{article.readingMinutes} min read</span>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      // Not immutable (the default): an approved edit can change the title.
      headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" },
    },
  );
}
