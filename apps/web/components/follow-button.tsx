"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import type { FollowKind } from "@/lib/follows";

/**
 * Follow / Following toggle for a user or tag, for signed-in users with a username.
 * Signed-out visitors get a sign-in link instead (see FollowControl).
 */
export function FollowButton({
  kind,
  target,
  label,
  initialFollowing,
}: {
  kind: FollowKind;
  target: string;
  /** Who or what is followed, for screen readers: "Riya Menon", "#dsa". */
  label: string;
  initialFollowing: boolean;
}) {
  const router = useRouter();
  const [following, setFollowing] = useState(initialFollowing);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setPending(true);
    setError(null);
    const response = await fetch("/api/follows", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, target, on: !following }),
    }).catch(() => null);
    const json = (await response?.json().catch(() => null)) as {
      following?: boolean;
      message?: string;
    } | null;
    setPending(false);
    if (response?.ok && typeof json?.following === "boolean") {
      setFollowing(json.following);
      // Refreshes the follower count on a profile.
      if (kind === "user") router.refresh();
    } else {
      setError(json?.message ?? "Couldn't update. Try again.");
    }
  }

  return (
    <div className="flex flex-col items-center gap-1">
      <Button
        variant={following ? "secondary" : "primary"}
        aria-pressed={following}
        aria-label={`${following ? "Following" : "Follow"} ${label}`}
        disabled={pending}
        onClick={toggle}
      >
        {following ? "Following" : "Follow"}
      </Button>
      {error ? (
        <p role="alert" className="m-0 text-[13px] text-accent-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
