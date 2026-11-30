"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getDb } from "@needcode/db";
import { articleTags } from "@/lib/articles/public";
import { protectAction } from "@/lib/auth/roles";
import { requireOnboardedUser } from "@/lib/auth/server";
import { routes } from "@/lib/routes";
import {
  addToSeries,
  createSeries,
  deleteSeries,
  moveInSeries,
  removeFromSeries,
  renameSeries,
  SeriesError,
  type SeriesChange,
} from "@/lib/series";

export type SeriesState = { ok: boolean; message: string } | null;

const DONE = {
  create: "Series created.",
  rename: "Renamed.",
  delete: "Series deleted. Its articles are still published.",
  add: "Added as the last part.",
  remove: "Removed from the series.",
  up: "Moved up.",
  down: "Moved down.",
} as const;
type Intent = keyof typeof DONE;

/** Every form on Dashboard › Series. The `intent` button picks what to do. */
export async function saveSeries(_previous: SeriesState, form: FormData): Promise<SeriesState> {
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const intent = field("intent") as Intent;
  if (!(intent in DONE)) return { ok: false, message: "Unknown action." };

  const result = await protectAction(async () => {
    const user = await requireOnboardedUser();
    const db = getDb();
    try {
      const change: SeriesChange = await {
        create: () => createSeries(db, user.id, field("title")),
        rename: () => renameSeries(db, user.id, field("seriesId"), field("title")),
        delete: () => deleteSeries(db, user.id, field("seriesId")),
        add: () => addToSeries(db, user.id, field("seriesId"), field("articleId")),
        remove: () => removeFromSeries(db, user.id, field("articleId")),
        up: () => moveInSeries(db, user.id, field("articleId"), -1),
        down: () => moveInSeries(db, user.id, field("articleId"), 1),
      }[intent]();
      // Pages of the series' parts carry its tag; a newly added part doesn't yet.
      updateTag(articleTags.series(change.seriesId));
      for (const id of change.articleIds) updateTag(articleTags.article(id));
      revalidatePath(routes.dashboardSeries);
      return { ok: true, message: DONE[intent] };
    } catch (error) {
      if (error instanceof SeriesError) return { ok: false, message: error.message };
      throw error;
    }
  });
  return result.ok
    ? result.data
    : { ok: false, message: "Your session has ended. Please sign in again." };
}
