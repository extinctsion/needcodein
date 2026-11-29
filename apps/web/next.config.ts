import type { NextConfig } from "next";
import { mediaOrigin, securityHeaders } from "./lib/security/headers";

// Uploaded images (R2_PUBLIC_URL), optimised by next/image. Read at build time, like the CSP.
const media = mediaOrigin(process.env);

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  poweredByHeader: false,
  images: {
    // On Netlify, next/image is served by Netlify Image CDN, which allows these hosts too.
    remotePatterns: media ? [new URL(`${media}/images/**`)] : [],
    formats: ["image/avif", "image/webp"],
  },
  // CSP, HSTS and friends on every route. Read at build time: R2_* must be set for the build.
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders() }];
  },
  partialPrefetching: true,
  // Articles live at /@username/slug. A folder name can't start with "@" (that marks a parallel
  // route), so the pages are app/u/[username] and app/u/[username]/[slug]; its internal address redirects to the public one.
  async rewrites() {
    return [
      { source: "/@:username", destination: "/u/:username" },
      { source: "/@:username/:slug", destination: "/u/:username/:slug" },
    ];
  },
  async redirects() {
    return [
      { source: "/u/:username", destination: "/@:username", permanent: true },
      { source: "/u/:username/:slug", destination: "/@:username/:slug", permanent: true },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
