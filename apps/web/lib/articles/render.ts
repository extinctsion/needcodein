import type { RenderOptions } from "@needcode/markdown";
import { mediaOrigin } from "@/lib/security/headers";
import { siteUrl } from "@/lib/site";

/**
 * Options for `renderMarkdown()` on article bodies. The editor preview and the published article
 * page must both use these, so the preview shows exactly what will be published.
 */
export function articleRenderOptions(
  env: Record<string, string | undefined> = process.env,
): RenderOptions {
  const media = mediaOrigin(env);
  return { siteOrigin: siteUrl(env).origin, imageOrigins: media ? [media] : [] };
}
