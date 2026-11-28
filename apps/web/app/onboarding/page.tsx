import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@needcode/db";
import { Card } from "@/components/ui";
import { safeNextPath } from "@/lib/auth/cookies";
import { suggestUsername } from "@/lib/auth/onboarding";
import { requireUserOrRedirect } from "@/lib/auth/server";
import { onboardingPath } from "@/lib/routes";
import { UsernameForm } from "./username-form";

export const metadata: Metadata = {
  title: "Choose a username",
  robots: { index: false },
};

/** First sign-in: pick a username before writing. Google sign-in sends new users here. */
export default function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col items-center px-4 py-12 sm:px-6 sm:py-20">
      <Card size="lg" className="flex w-full max-w-md flex-col gap-5 p-6 sm:p-8">
        <h1 className="text-3xl leading-tight">Choose a username</h1>
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <OnboardingBody searchParams={searchParams} />
        </Suspense>
      </Card>
    </main>
  );
}

async function OnboardingBody({ searchParams }: Pick<PageProps<"/onboarding">, "searchParams">) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const next = safeNextPath(rawNext);

  const user = await requireUserOrRedirect(onboardingPath(next));
  if (user.username) redirect(next);

  const db = getDb();
  const account = await db.user.findUnique({
    where: { id: user.id },
    select: { name: true, email: true },
  });
  const suggestion = (await suggestUsername(db, account ?? {})) ?? "";

  return (
    <>
      <p className="text-muted">
        Welcome{user.name ? `, ${user.name}` : ""}! Your username is how people find you and credit
        your articles.
      </p>
      <UsernameForm suggestion={suggestion} next={next} />
    </>
  );
}
