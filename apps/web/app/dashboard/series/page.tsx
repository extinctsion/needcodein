import type { Metadata } from "next";
import NextLink from "@/components/ui/next-link";
import { Suspense } from "react";
import { getDb } from "@needcode/db";
import { Button, Card, Input, Select, SkeletonCardList } from "@/components/ui";
import { requireOnboardedUserOrRedirect } from "@/lib/auth/server";
import { routes } from "@/lib/routes";
import { loadMySeries, SERIES_TITLE_MAX_LENGTH } from "@/lib/series";
import { SeriesForm } from "./series-form";

export const metadata: Metadata = { title: "My series", robots: { index: false } };

/** Dashboard › Series (#38): group your published articles into ordered parts. */
export default function SeriesPage() {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-2">
        <NextLink href={routes.dashboard} className="text-sm text-accent-text">
          ← My articles
        </NextLink>
        <h1 className="m-0 text-[32px] leading-tight sm:text-[40px]">My series</h1>
        <p className="m-0 max-w-2xl text-muted">
          Group published articles into a series. Each part&apos;s page lists the others in order,
          with links to the previous and next part.
        </p>
      </div>
      <Suspense fallback={<SkeletonCardList label="Loading your series…" />}>
        <MySeries />
      </Suspense>
    </main>
  );
}

const STATUS_NOTE: Record<string, string> = { ARCHIVED: " (archived, hidden from readers)" };

async function MySeries() {
  const user = await requireOnboardedUserOrRedirect(routes.dashboardSeries);
  const { series, available } = await loadMySeries(getDb(), user.id);
  const row = "flex flex-wrap items-end gap-3";

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {series.map((s) => (
        <Card
          key={s.id}
          as="section"
          aria-label={s.title}
          className="flex flex-col gap-4 p-5 sm:p-6"
        >
          <SeriesForm className={row}>
            <input type="hidden" name="seriesId" value={s.id} />
            <Input
              label="Series title"
              name="title"
              defaultValue={s.title}
              required
              maxLength={SERIES_TITLE_MAX_LENGTH}
              fieldClassName="min-w-0 grow"
            />
            <Button type="submit" name="intent" value="rename" variant="secondary">
              Rename
            </Button>
            <Button type="submit" name="intent" value="delete" variant="ghost">
              Delete series
            </Button>
          </SeriesForm>

          {s.articles.length === 0 ? (
            <p className="m-0 text-muted">No parts yet. Add a published article below.</p>
          ) : (
            <ol className="m-0 flex flex-col gap-2 p-0">
              {s.articles.map((a, i) => (
                <li key={a.id} className="list-none">
                  <SeriesForm className="flex flex-wrap items-center gap-2 rounded-control border border-border p-2 pl-3">
                    <input type="hidden" name="articleId" value={a.id} />
                    <span className="min-w-0 grow">
                      <span className="text-muted">Part {i + 1}: </span>
                      {a.title}
                      {STATUS_NOTE[a.status] ?? ""}
                    </span>
                    <Button
                      type="submit"
                      name="intent"
                      value="up"
                      variant="ghost"
                      size="icon"
                      disabled={i === 0}
                      aria-label={`Move “${a.title}” up`}
                    >
                      ↑
                    </Button>
                    <Button
                      type="submit"
                      name="intent"
                      value="down"
                      variant="ghost"
                      size="icon"
                      disabled={i === s.articles.length - 1}
                      aria-label={`Move “${a.title}” down`}
                    >
                      ↓
                    </Button>
                    <Button type="submit" name="intent" value="remove" variant="ghost">
                      Remove
                    </Button>
                  </SeriesForm>
                </li>
              ))}
            </ol>
          )}

          {available.length > 0 ? (
            <SeriesForm className={row}>
              <input type="hidden" name="seriesId" value={s.id} />
              <Select
                label="Add a published article"
                name="articleId"
                fieldClassName="min-w-0 grow"
              >
                {available.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </Select>
              <Button type="submit" name="intent" value="add" variant="secondary">
                Add part
              </Button>
            </SeriesForm>
          ) : null}
        </Card>
      ))}

      <Card as="section" aria-labelledby="new-series" className="flex flex-col gap-3 p-5 sm:p-6">
        <h2 id="new-series" className="m-0 text-xl">
          New series
        </h2>
        <SeriesForm className={row}>
          <Input
            label="Title"
            name="title"
            required
            maxLength={SERIES_TITLE_MAX_LENGTH}
            placeholder="e.g. Designing a chat app"
            fieldClassName="min-w-0 grow"
          />
          <Button type="submit" name="intent" value="create">
            Create series
          </Button>
        </SeriesForm>
      </Card>
    </div>
  );
}
