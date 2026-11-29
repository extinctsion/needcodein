import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Card } from "./card";

/** A pulsing placeholder shape; give it a size and a `rounded-*` class. Hidden from screen readers: put a group of them in <Loading>. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("animate-pulse bg-sunk motion-reduce:animate-none", className)}
    />
  );
}

/** Wraps skeletons so screen readers hear `label` once, not one message per shape. */
export function Loading({
  label = "Loading…",
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Lines of text; the last one is shorter, like the end of a paragraph. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-4 rounded-md", i === lines - 1 ? "w-3/5" : "w-full")} />
      ))}
    </div>
  );
}

/** Same outline as FeedCard: author row, title, tags and counts. */
export function SkeletonCard() {
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <Skeleton className="size-8 rounded-full" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-28 rounded-md" />
          <Skeleton className="h-3 w-20 rounded-md" />
        </div>
      </div>
      <Skeleton className="h-6 w-4/5 rounded-md" />
      <div className="flex gap-2">
        <Skeleton className="h-6 w-16 rounded-full rounded-md" />
        <Skeleton className="h-6 w-20 rounded-full rounded-md" />
      </div>
      <div className="flex justify-between">
        <Skeleton className="h-4 w-24 rounded-md" />
        <Skeleton className="h-4 w-16 rounded-md" />
      </div>
    </Card>
  );
}

/** A stack of card skeletons, for lists of articles. */
export function SkeletonCardList({ count = 3, label }: { count?: number; label?: string }) {
  return (
    <Loading label={label} className="flex flex-col gap-4">
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} />
      ))}
    </Loading>
  );
}
