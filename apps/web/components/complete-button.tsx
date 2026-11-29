"use client";

import { useActionState } from "react";
import { saveProgress } from "@/app/progress/actions";
import { Button } from "@/components/ui";

// "Mark as complete" for a learning-track topic. A plain form posting to a server action, so it
// also works without JavaScript. Rendered by <TopicComplete>, which knows who is looking.

export function CompleteButton({
  topicId,
  topicTitle,
  done,
}: {
  topicId: string;
  topicTitle: string;
  done: boolean;
}) {
  const [state, action, pending] = useActionState(saveProgress, { done });
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="topicId" value={topicId} />
      <input type="hidden" name="done" value={String(!state.done)} />
      <Button
        type="submit"
        variant={state.done ? "secondary" : "primary"}
        aria-pressed={state.done}
        disabled={pending}
      >
        {state.done ? "Completed ✓" : "Mark as complete"}
        <span className="sr-only"> {topicTitle}</span>
      </Button>
      <p role="status" className="m-0 text-sm text-muted empty:hidden">
        {state.error}
      </p>
    </form>
  );
}
