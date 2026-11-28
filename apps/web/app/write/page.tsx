import type { Metadata } from "next";
import { Suspense } from "react";
import { getDb } from "@needcode/db";
import { loadEditorOptions } from "@/lib/articles/drafts";
import { requireOnboardedUserOrRedirect } from "@/lib/auth/server";
import { mediaConfig } from "@/lib/media/storage";
import { routes } from "@/lib/routes";
import { ArticleEditor } from "./editor";
import { EditorLoading } from "./editor-loading";

export const metadata: Metadata = {
  title: "Write",
  robots: { index: false },
};

/**
 * A new article. Nothing is stored until the writer types something; the first autosave creates
 * the draft and moves the address to /write/{id}. Signed-out visitors go to sign-in and new
 * users to onboarding first.
 */
export default function WritePage() {
  return (
    <Suspense fallback={<EditorLoading />}>
      <NewArticle />
    </Suspense>
  );
}

async function NewArticle() {
  await requireOnboardedUserOrRedirect(routes.write);
  const { topics, tags } = await loadEditorOptions(getDb());
  return (
    <ArticleEditor
      initial={{
        id: null,
        status: "DRAFT",
        updatedAt: null,
        title: "",
        bodyMarkdown: "",
        coverUrl: null,
        topicId: null,
        tags: [],
      }}
      topics={topics}
      tags={tags}
      uploadsEnabled={mediaConfig() !== null}
    />
  );
}
