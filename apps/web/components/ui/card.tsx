import type { ComponentProps, ElementType } from "react";
import { cn } from "@/lib/cn";

type CardProps<T extends ElementType> = {
  as?: T;
  /** `lg` is the featured card: 16px radius. */
  size?: "md" | "lg";
  /** Default padding. Pass `false` for cards with a full-bleed cover image. */
  padded?: boolean;
} & Omit<ComponentProps<T>, "as">;

/** A surface with a border. Renders a <div> unless `as` is given (often `article`). */
export function Card<T extends ElementType = "div">({
  as,
  size = "md",
  padded = true,
  className,
  ...props
}: CardProps<T>) {
  const Component: ElementType = as ?? "div";
  return (
    <Component
      className={cn(
        "border border-border bg-surface text-text",
        size === "lg" ? "overflow-hidden rounded-card-lg" : "rounded-card",
        padded && "px-6 py-5",
        className,
      )}
      {...props}
    />
  );
}
