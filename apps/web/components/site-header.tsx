import NextLink from "next/link";
import { BellIcon, SearchIcon } from "@/components/icons";
import { LogoMark, Wordmark } from "@/components/logo";
import { SearchInput } from "@/components/search-input";
import { Avatar, ButtonLink, buttonClasses, initials } from "@/components/ui";
import { cn } from "@/lib/cn";
import { routes } from "@/lib/routes";

export type HeaderUser = {
  name: string | null;
  username: string | null;
  avatarUrl: string | null;
};

type SiteHeaderProps = {
  /** The signed-in user, or null when signed out. */
  user?: HeaderUser | null;
  unreadNotifications?: number;
  /** While the session streams in: keep the account slot empty instead of flashing "Sign in". */
  loading?: boolean;
};

/**
 * Site header: logo, search, Write, notifications and the user's avatar.
 * Below 640px the wordmark and search box are replaced by the mark and a search button,
 * so everything fits at 390px.
 */
export function SiteHeader({
  user = null,
  unreadNotifications = 0,
  loading = false,
}: SiteHeaderProps) {
  return (
    <header className="border-b border-border bg-surface text-text">
      <div className="mx-auto flex max-w-page items-center gap-4 px-4 py-3 sm:px-6">
        <NextLink
          href={routes.home}
          aria-label="needcode home"
          className="flex flex-none items-center gap-2.5 text-text no-underline"
        >
          <LogoMark size={30} />
          <Wordmark className="hidden sm:inline" />
        </NextLink>

        <form
          role="search"
          action={routes.search}
          method="get"
          className="relative hidden max-w-[560px] flex-auto items-center sm:flex"
        >
          <label htmlFor="site-search" className="sr-only">
            Search articles
          </label>
          <SearchIcon size={18} className="pointer-events-none absolute left-3.5 text-muted" />
          <SearchInput
            id="site-search"
            name="q"
            type="search"
            placeholder="Search articles, topics, tags…"
            className="h-11 w-full rounded-control border border-border bg-bg pr-3.5 pl-[42px] text-[15px] text-text placeholder:text-muted"
          />
        </form>

        <nav aria-label="Account" className="ml-auto flex items-center gap-2">
          <NextLink
            href={routes.search}
            aria-label="Search"
            className={cn(buttonClasses({ variant: "ghost", size: "icon" }), "sm:hidden")}
          >
            <SearchIcon size={22} />
          </NextLink>

          {user?.username ? (
            <ButtonLink href={routes.dashboard} variant="ghost" className="max-md:hidden">
              My articles
            </ButtonLink>
          ) : null}
          <ButtonLink href={routes.write}>Write</ButtonLink>

          {loading ? (
            <span aria-hidden="true" className="size-11 flex-none" />
          ) : user ? (
            <>
              <NextLink
                href={routes.notifications}
                aria-label={
                  unreadNotifications > 0
                    ? `Notifications, ${unreadNotifications} unread`
                    : "Notifications"
                }
                className={cn(buttonClasses({ variant: "ghost", size: "icon" }), "relative")}
              >
                <BellIcon size={22} />
                {unreadNotifications > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 min-w-[18px] rounded-full bg-accent px-1 text-center text-[11px] leading-[18px] font-bold text-on-accent"
                  >
                    {unreadNotifications > 99 ? "99+" : unreadNotifications}
                  </span>
                ) : null}
              </NextLink>
              <NextLink
                href={user.username ? routes.profile(user.username) : routes.onboarding}
                // Without a photo the avatar shows initials, so the name includes them (WCAG 2.5.3).
                aria-label={[
                  user.avatarUrl ? null : initials(user.name),
                  user.username ? "Your profile" : "Choose a username",
                ]
                  .filter(Boolean)
                  .join(", ")}
                className="flex size-11 items-center justify-center rounded-full"
              >
                <Avatar name={user.name} src={user.avatarUrl} size="lg" tone="accent" />
              </NextLink>
            </>
          ) : (
            <ButtonLink href={routes.signIn} variant="ghost">
              Sign in
            </ButtonLink>
          )}
        </nav>
      </div>
    </header>
  );
}
