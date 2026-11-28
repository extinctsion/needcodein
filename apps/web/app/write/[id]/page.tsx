import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@needcode/db";
import { ButtonLink, Card } from "@/components/ui";
import { STATUS_LABELS, isEditableStatus } from "@/lib/articles/draft";
import { loadArticleForEditor, loadEditorOptions } from "@/lib/articles/drafts";
import { requireOnboardedUserOrRedirect } from "@/lib/auth/server";
import { mediaConfig } from "@/lib/media/storage";
import { routes } from "@/lib/routes";
import { ArticleEditor } from "../editor";
import { EditorLoading } from "../editor-loading";

export const metadata: Metadata = {
  title: "Edit draft",
  robots: { index: false },
};

/** One of the signed-in writer's drafts. Anyone else's article, or a missing one, is a 404. */
export default function EditArticlePage({ params }: PageProps<"/write/[id]">) {
  return (
    <Suspense fallback={<EditorLoading />}>
      <EditArticle params={params} />
    </Suspense>
  );
}

async function EditArticle({ params }: { params: PageProps<"/write/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireOnboardedUserOrRedirect(routes.editArticle(id));
  const db = getDb();
  const article = await loadArticleForEditor(db, user.id, id);
  // Same answer for "doesn't exist" and "not yours", so ids can't be probed.
  if (!article) notFound();

  if (!isEditableStatus(article.status)) {
    return (
      <main className="mx-auto flex w-full max-w-page flex-1 flex-col px-4 py-12 sm:px-6 sm:py-20">
        <Card size="lg" className="flex max-w-2xl flex-col gap-4 p-6 sm:p-8">
          <h1 className="m-0 text-3xl leading-tight">{article.title || "Untitled"}</h1>
          <p className="m-0 text-muted">
            This article is <strong className="text-text">{STATUS_LABELS[article.status]}</strong>,
            so it can&apos;t be edited right now.
          </p>
          <ButtonLink href={routes.write} variant="secondary" className="self-start">
            Write something new
          </ButtonLink>
        </Card>
      </main>
    );
  }

  const { topics, tags } = await loadEditorOptions(db);
  return (
    <ArticleEditor
      initial={article}
      topics={topics}
      tags={tags}
      uploadsEnabled={mediaConfig() !== null}
    />
  );
}
