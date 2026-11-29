import { renderMarkdown } from "@needcode/markdown";
import { MarkdownBody } from "@/components/markdown";
import { articleRenderOptions } from "@/lib/articles/render";

// Shiki reads the clock, so rendering must happen inside a cache scope to prerender.
async function render(markdown: string): Promise<string> {
  "use cache";
  return (await renderMarkdown(markdown, articleRenderOptions())).html;
}

/** A static page (Terms, Privacy...) whose text lives in lib/legal as Markdown. */
export async function LegalPage({ title, markdown }: { title: string; markdown: string }) {
  return (
    <main className="mx-auto box-border w-full max-w-3xl px-4 pt-6 pb-18 sm:px-6">
      <article className="flex flex-col gap-6 rounded-card-lg border border-border bg-surface p-5 sm:p-9">
        <h1 className="m-0 text-4xl leading-tight">{title}</h1>
        <MarkdownBody html={await render(markdown)} />
      </article>
    </main>
  );
}
