import { cn } from "@/lib/cn";
import { MermaidScope } from "./mermaid-scope";

type Props = {
  /**
   * Output of `renderMarkdown()` from `@needcode/markdown` (or `Article.bodyHtml`, which stores
   * it). Never pass anything else: this is where the HTML is inserted unescaped, and that is safe
   * only because the renderer sanitized it. See docs/markdown.md.
   */
  html: string;
  /** `hasMermaid` from `renderMarkdown()`: Mermaid is downloaded only when there is a diagram. */
  hasMermaid?: boolean;
  className?: string;
};

/**
 * A rendered article body, styled by app/markdown.css. The article page and the editor preview
 * both use it, so they look the same. No hooks: works in server and client components.
 */
export function MarkdownBody({ html, hasMermaid = false, className }: Props) {
  const body = (
    <div
      className={cn("markdown-body", className)}
      // Sanitized by @needcode/markdown (rehype-sanitize) before it gets here.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
  return hasMermaid ? <MermaidScope>{body}</MermaidScope> : body;
}
