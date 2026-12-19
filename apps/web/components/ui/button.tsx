import NextLink from "./next-link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "md" | "icon";

const base =
  "inline-flex items-center justify-center gap-2 rounded-control text-[15px] font-semibold " +
  "no-underline transition-colors select-none cursor-pointer " +
  "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent-hover",
  secondary: "border border-border bg-surface text-text hover:bg-sunk",
  ghost: "bg-transparent text-text hover:bg-sunk",
};

// Both sizes are 44px tall: the minimum touch target.
const sizes: Record<ButtonSize, string> = {
  md: "h-11 px-[18px]",
  icon: "size-11 flex-none",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(base, variants[variant], sizes[size], className);
}

type ButtonProps = ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize };

/** A real <button>. Defaults to `type="button"` so it never submits a form by accident. */
export function Button({ variant, size, className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonClasses({ variant, size, className })} {...props} />;
}

type ButtonLinkProps = ComponentProps<typeof NextLink> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

/** A link styled as a button. Use it for navigation ("Write"), and `Button` for actions. */
export function ButtonLink({ variant, size, className, ...props }: ButtonLinkProps) {
  return <NextLink className={buttonClasses({ variant, size, className })} {...props} />;
}
