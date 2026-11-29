import { getDb } from "@needcode/db";
import { ButtonLink } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/server";
import { isFollowing, type FollowKind } from "@/lib/follows";
import { onboardingPath, routes } from "@/lib/routes";
import { FollowButton } from "./follow-button";

/**
 * The Follow button with the viewer's current state. Reads the session, so render it inside
 * <Suspense>. Signed-out visitors get "Follow" as a link to sign in, coming back to `returnTo`.
 */
export async function FollowControl({
  kind,
  target,
  label,
  returnTo,
}: {
  kind: FollowKind;
  target: string;
  label: string;
  returnTo: string;
}) {
  const viewer = await getCurrentUser().catch(() => null);
  if (!viewer?.username) {
    const href = viewer
      ? onboardingPath(returnTo)
      : `${routes.signIn}?next=${encodeURIComponent(returnTo)}`;
    return (
      <ButtonLink href={href} aria-label={`Follow ${label}`}>
        Follow
      </ButtonLink>
    );
  }
  const following = await isFollowing(getDb(), viewer.id, kind, target);
  return <FollowButton kind={kind} target={target} label={label} initialFollowing={following} />;
}
