import NextLink from "./next-link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

type LinkProps = ComponentProps<typeof NextLink> & {
  /** `accent` for links in running text; `plain` inherits the colour (titles, names). */
  tone?: "accent" | "plain" | "muted";
};

const tones = {
  accent: "text-accent-text hover:text-accent-text-hover underline underline-offset-4",
  plain: "text-text no-underline hover:underline underline-offset-4",
  muted: "text-muted no-underline hover:text-text hover:underline underline-offset-4",
};

/** An internal link, rendered with next/link. For external URLs, pass the full `href`. */
export function Link({ tone = "accent", className, ...props }: LinkProps) {
  return <NextLink className={cn(tones[tone], className)} {...props} />;
}
