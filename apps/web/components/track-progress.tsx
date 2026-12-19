import NextLink from "@/components/ui/next-link";
import { getDb } from "@needcode/db";
import { CompleteButton } from "@/components/complete-button";
import { ButtonLink } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/server";
import { routes } from "@/lib/routes";
import { isTopicComplete, trackProgress, type TrackProgressSummary } from "@/lib/tracks/progress";

// Learning-track progress for whoever is looking. These read the session and the database, so
// render them inside <Suspense> on cached pages. See docs/tracks.md#progress.

/** "Mark as complete" for a topic. Signed-out readers get a sign-in link back to `returnTo`. */
export async function TopicComplete({
  topicId,
  topicTitle,
  returnTo,
}: {
  topicId: string;
  topicTitle: string;
  returnTo: string;
}) {
  const viewer = await getCurrentUser().catch(() => null);
  if (!viewer) {
    return (
      <ButtonLink
        href={`${routes.signIn}?next=${encodeURIComponent(returnTo)}`}
        variant="secondary"
      >
        Sign in to track progress
      </ButtonLink>
    );
  }
  const done = await isTopicComplete(getDb(), viewer.id, topicId);
  return <CompleteButton topicId={topicId} topicTitle={topicTitle} done={done} />;
}

/** The viewer's progress bar for one track. Nothing for signed-out readers. */
export async function ViewerTrackProgress({ trackId }: { trackId: string }) {
  const viewer = await getCurrentUser().catch(() => null);
  if (!viewer) return null;
  const [summary] = await trackProgress(getDb(), viewer.id, trackId);
  return summary ? <ProgressBar summary={summary} /> : null;
}

export function ProgressBar({
  summary,
  linked,
}: {
  summary: TrackProgressSummary;
  linked?: boolean;
}) {
  const percent = Math.round((summary.done / summary.total) * 100);
  const label = `${summary.title} progress`;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3 text-sm">
        {linked ? (
          <NextLink
            href={summary.href}
            className="inline-flex min-h-11 items-center font-semibold text-text"
          >
            {summary.title}
          </NextLink>
        ) : (
          <span className="font-semibold">Your progress</span>
        )}
        <span className="text-muted tabular-nums">
          {summary.done} of {summary.total} topics
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={summary.total}
        aria-valuenow={summary.done}
        aria-valuetext={`${summary.done} of ${summary.total} topics complete`}
        className="h-2 overflow-hidden rounded-full bg-sunk"
      >
        <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
