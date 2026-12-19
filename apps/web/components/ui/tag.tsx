import NextLink from "./next-link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { routes } from "@/lib/routes";

const chipBase =
  "inline-flex flex-none items-center rounded-full border px-3.5 py-2 text-sm no-underline transition-colors";

export function chipClasses(selected = false, className?: string) {
  return cn(
    chipBase,
    selected
      ? "border-inverse bg-inverse font-semibold text-on-inverse"
      : "border-border bg-transparent text-text hover:bg-sunk",
    className,
  );
}

type TagChipLinkProps = ComponentProps<typeof NextLink> & { selected?: boolean };

/**
 * A filter pill, as in the home feed's tag filter. Rendered as a link, because choosing a
 * tag changes the URL. The selected chip gets `aria-current`.
 */
export function TagChip({ selected = false, className, ...props }: TagChipLinkProps) {
  return (
    <NextLink
      aria-current={selected ? "true" : undefined}
      className={chipClasses(selected, className)}
      {...props}
    />
  );
}

type TagChipButtonProps = ComponentProps<"button"> & { selected?: boolean };

/** The same pill as a toggle button, for choices that don't change the URL. */
export function TagChipButton({
  selected = false,
  className,
  type = "button",
  ...props
}: TagChipButtonProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={chipClasses(selected, cn("cursor-pointer", className))}
      {...props}
    />
  );
}

/** A small "#tag" link on article cards. */
export function Tag({ slug, className }: { slug: string; className?: string }) {
  return (
    <NextLink
      href={routes.tag(slug)}
      className={cn(
        "inline-flex items-center rounded-md bg-sunk px-2 py-1 text-[13px] text-muted no-underline hover:text-text",
        className,
      )}
    >
      #{slug}
    </NextLink>
  );
}
