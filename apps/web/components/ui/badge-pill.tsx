import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type BadgePillProps = {
  children: ReactNode;
  icon?: ReactNode;
  /** `accent` for "Featured for this topic" and earned badges; `neutral` for counts and statuses. */
  tone?: "accent" | "neutral";
  className?: string;
};

/** A small rounded label. Not interactive: wrap it in a link if it should go somewhere. */
export function BadgePill({ children, icon, tone = "accent", className }: BadgePillProps) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold",
        tone === "accent" ? "bg-accent-soft text-accent-text" : "bg-sunk text-muted",
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}
