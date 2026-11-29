import { getDb } from "@needcode/db";
import { FollowButton } from "@/components/follow-button";
import { ButtonLink } from "@/components/ui";
import type { SessionUser } from "@/lib/auth/session";
import { isFollowing, type FollowTarget } from "@/lib/follows";
import { onboardingPath, routes } from "@/lib/routes";

/**
 * Follow for a person or tag, given who is looking. Signed-out readers get a sign-in link and new
 * users an onboarding link, both coming back to `returnTo`. Reads the database: never cache it.
 */
export async function Follow({
  viewer,
  target,
  name,
  returnTo,
}: {
  viewer: SessionUser | null;
  target: FollowTarget;
  name: string;
  returnTo: string;
}) {
  if (!viewer?.username) {
    const href = viewer
      ? onboardingPath(returnTo)
      : `${routes.signIn}?next=${encodeURIComponent(returnTo)}`;
    return (
      <ButtonLink href={href}>
        Follow<span className="sr-only"> {name}</span>
      </ButtonLink>
    );
  }
  const following = await isFollowing(getDb(), viewer.id, target);
  return <FollowButton target={target} name={name} following={following} />;
}
