"use client";

import { useActionState } from "react";
import { saveFollow } from "@/app/follow/actions";
import { Button } from "@/components/ui";
import type { FollowTarget } from "@/lib/follows";

// The Follow / Following button. A plain form posting to a server action, so it also works
// without JavaScript. Rendered by <Follow>, which knows who is looking.

export function FollowButton({
  target,
  name,
  following,
}: {
  target: FollowTarget;
  /** What is followed, for screen readers: "Riya", "#dsa". */
  name: string;
  following: boolean;
}) {
  const [state, action, pending] = useActionState(saveFollow, { following });
  return (
    <form action={action} className="flex flex-col items-center gap-1">
      <input type="hidden" name="kind" value={target.kind} />
      <input type="hidden" name="id" value={target.kind === "tag" ? target.slug : target.id} />
      <input type="hidden" name="on" value={String(!state.following)} />
      <Button
        type="submit"
        variant={state.following ? "secondary" : "primary"}
        aria-pressed={state.following}
        disabled={pending}
      >
        {state.following ? "Following" : "Follow"}
        <span className="sr-only"> {name}</span>
      </Button>
      <p role="status" className="m-0 text-sm text-muted empty:hidden">
        {state.error}
      </p>
    </form>
  );
}
