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
export default function WritePage({ searchParams }: PageProps<"/write">) {
  return (
    <Suspense fallback={<EditorLoading />}>
      <NewArticle searchParams={searchParams} />
    </Suspense>
  );
}

async function NewArticle({ searchParams }: { searchParams: PageProps<"/write">["searchParams"] }) {
  const { topic: wanted } = await searchParams;
  const returnTo =
    typeof wanted === "string"
      ? `${routes.write}?topic=${encodeURIComponent(wanted)}`
      : routes.write;
  await requireOnboardedUserOrRedirect(returnTo);
  const { topics, tags } = await loadEditorOptions(getDb());
  // "Submit your approach" on an article page links here with ?topic=<id>. Unknown ids are ignored.
  const topicId =
    typeof wanted === "string" &&
    topics.some((group) => group.topics.some((topic) => topic.id === wanted))
      ? wanted
      : null;
  return (
    <ArticleEditor
      initial={{
        id: null,
        status: "DRAFT",
        updatedAt: null,
        title: "",
        bodyMarkdown: "",
        coverUrl: null,
        topicId,
        tags: [],
        proposedTags: [],
      }}
      topics={topics}
      tags={tags}
      uploadsEnabled={mediaConfig() !== null}
    />
  );
}
