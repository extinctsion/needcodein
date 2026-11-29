import { Card, Loading, Skeleton } from "@/components/ui";

/** Shown while the session and the editor's options load. Outlines the editor's layout. */
export function EditorLoading() {
  return (
    <main className="mx-auto w-full max-w-page flex-1 px-4 py-12 sm:px-6">
      <Loading label="Loading the editor…">
        <Card size="lg" padded={false} className="flex flex-col gap-5 p-5 sm:p-8">
          <div className="flex gap-2">
            <Skeleton className="h-11 w-20 rounded-control" />
            <Skeleton className="h-11 w-24 rounded-control" />
          </div>
          <Skeleton className="h-11 w-full rounded-control" />
          <Skeleton className="h-11 w-2/3 rounded-control" />
          <div className="flex flex-wrap gap-2">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="size-11 rounded-control" />
            ))}
          </div>
          <Skeleton className="h-80 w-full rounded-control" />
        </Card>
      </Loading>
    </main>
  );
}
