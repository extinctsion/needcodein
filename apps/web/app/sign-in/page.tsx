import type { Metadata } from "next";
import { Suspense } from "react";
import { GoogleIcon } from "@/components/icons";
import { Button, Card, buttonClasses } from "@/components/ui";
import { safeNextPath } from "@/lib/auth/cookies";
import { getCurrentSession } from "@/lib/auth/server";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false },
};

const ERRORS: Record<string, string> = {
  cancelled: "Sign-in was cancelled. You can try again whenever you like.",
  expired: "That sign-in link expired. Please try again.",
  failed: "We couldn't sign you in with Google. Please try again.",
  banned: "This account can't sign in. If you think this is a mistake, contact us.",
  email_conflict: "Another needcode account already uses this email address. Please contact us.",
  unavailable: "Google sign-in isn't set up on this server yet.",
};

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col items-center px-4 py-12 sm:px-6 sm:py-20">
      <Card size="lg" className="flex w-full max-w-md flex-col gap-5 p-6 sm:p-8">
        <h1 className="text-3xl leading-tight">Sign in to needcode</h1>
        <Suspense fallback={<SignedOut next="/" />}>
          <SignInBody searchParams={searchParams} />
        </Suspense>
      </Card>
    </main>
  );
}

async function SignInBody({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const next = safeNextPath(first(params.next));
  const errorKey = first(params.error);
  const error = errorKey ? ERRORS[errorKey] : undefined;

  const session = await getCurrentSession();
  if (session) {
    const { user } = session;
    return (
      <>
        <p className="text-muted">
          You&apos;re signed in as{" "}
          <strong className="text-text">
            {user.username ? `@${user.username}` : (user.name ?? "your Google account")}
          </strong>
          .
        </p>
        <form method="post" action="/api/auth/sign-out">
          <Button type="submit" variant="secondary" className="w-full">
            Sign out
          </Button>
        </form>
        <form method="post" action="/api/auth/sign-out">
          <input type="hidden" name="scope" value="all" />
          <Button type="submit" variant="ghost" className="w-full">
            Sign out of all devices
          </Button>
        </form>
      </>
    );
  }

  return <SignedOut next={next} error={error} />;
}

function SignedOut({ next, error }: { next: string; error?: string }) {
  const href =
    next === "/" ? "/api/auth/google" : `/api/auth/google?next=${encodeURIComponent(next)}`;
  return (
    <>
      <p className="text-muted">
        Read, write and save articles on system design and DSA. We only use your Google name, email
        and photo.
      </p>
      {error ? (
        <p
          role="alert"
          className="rounded-control border border-border bg-sunk px-4 py-3 text-text"
        >
          {error}
        </p>
      ) : null}
      {/* A plain <a>: this goes to a route handler that redirects to Google, so no prefetch. */}
      <a href={href} className={buttonClasses({ variant: "secondary", className: "w-full" })}>
        <GoogleIcon size={18} />
        Continue with Google
      </a>
      <p className="text-sm text-muted">
        By continuing you agree to our{" "}
        <a href={routes.terms} className="text-accent-text">
          Terms
        </a>{" "}
        and{" "}
        <a href={routes.privacy} className="text-accent-text">
          Privacy policy
        </a>
        .
      </p>
    </>
  );
}
