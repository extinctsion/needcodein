import { LogoMark } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Link } from "@/components/ui";
import { GITHUB_URL, routes } from "@/lib/routes";

const links = [
  { href: routes.terms, label: "Terms" },
  { href: routes.privacy, label: "Privacy" },
  { href: routes.codeOfConduct, label: "Code of Conduct" },
  { href: routes.licence, label: "Article licence" },
  { href: GITHUB_URL, label: "GitHub" },
];

/** Site footer: licence note, legal links and the theme switch. */
export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border bg-surface text-sm text-muted">
      <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-8 gap-y-4 px-4 py-6 sm:px-6">
        <div className="flex max-w-xl items-start gap-3">
          <LogoMark size={24} className="mt-0.5" />
          <p className="leading-relaxed">
            An open-source community for system design and DSA articles. Site code is{" "}
            <Link href={`${GITHUB_URL}/blob/main/LICENSE`}>MIT</Link>; article text is{" "}
            <Link href={routes.licence}>CC BY-SA 4.0</Link>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-1">
              {links.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    tone="muted"
                    className="inline-flex min-h-11 items-center px-2"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <ThemeToggle />
        </div>
      </div>
    </footer>
  );
}
