import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, Link } from "@/components/ui";
import { requireOnboardedUserOrRedirect } from "@/lib/auth/server";
import { GITHUB_URL, routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Write",
  robots: { index: false },
};

/**
 * The editor's entry point. Only signed-in users with a username get in: everyone else is sent
 * to sign-in or onboarding first. The editor itself comes with #16.
 */
export default function WritePage() {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col px-4 py-12 sm:px-6 sm:py-20">
      <Card size="lg" className="flex max-w-3xl flex-col gap-4 p-6 sm:p-8">
        <h1 className="text-3xl leading-tight">Write an article</h1>
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <WriteBody />
        </Suspense>
      </Card>
    </main>
  );
}

async function WriteBody() {
  const user = await requireOnboardedUserOrRedirect(routes.write);
  return (
    <p className="text-muted">
      You&apos;re all set, @{user.username}. The editor is being built in the open:{" "}
      <Link href={`${GITHUB_URL}/issues/16`}>follow its progress on GitHub</Link>.
    </p>
  );
}
