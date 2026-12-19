import type { Metadata } from "next";
import NextLink from "@/components/ui/next-link";
import { Suspense } from "react";
import { getDb } from "@needcode/db";
import { Card, Loading, Skeleton } from "@/components/ui";
import { requireOnboardedUserOrRedirect } from "@/lib/auth/server";
import { routes } from "@/lib/routes";
import { DeleteAccountForm } from "./delete-account-form";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = {
  title: "Settings",
  robots: { index: false },
};

/** Settings: edit your public profile and theme, or delete the account. */
export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col items-center px-4 py-8 sm:px-6 sm:py-12">
      <Card size="lg" className="flex w-full max-w-xl flex-col gap-5 p-6 sm:p-8">
        <h1 className="m-0 text-3xl leading-tight">Settings</h1>
        <Suspense
          fallback={
            <Loading className="flex flex-col gap-4">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-11 w-full rounded-control" />
              ))}
            </Loading>
          }
        >
          <SettingsBody />
        </Suspense>
      </Card>
    </main>
  );
}

async function SettingsBody() {
  const user = await requireOnboardedUserOrRedirect(routes.settings);
  const initial = await getDb().user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      name: true,
      bio: true,
      location: true,
      websiteUrl: true,
      githubUrl: true,
      linkedinUrl: true,
      themePreference: true,
    },
  });
  return (
    <>
      <p className="m-0 text-[15px] text-muted">
        Shown on{" "}
        <NextLink
          href={routes.profile(user.username)}
          className="text-accent-text underline underline-offset-4"
        >
          your profile
        </NextLink>{" "}
        as @{user.username}. Usernames can&apos;t be changed yet.
      </p>
      <SettingsForm initial={initial} />
      <DeleteAccountForm username={user.username} />
    </>
  );
}
