"use client";

import { useEffect, useState } from "react";
import type { Heading } from "@needcode/markdown";
import { cn } from "@/lib/cn";

/** A heading counts as "being read" once its top is above this line (px from the top). */
const READING_LINE = 120;

/**
 * "On this page": links to the article's sections, highlighting the one being read. Without
 * JavaScript it is still a working list of links.
 */
export function TableOfContents({
  headings,
  className,
}: {
  headings: readonly Pick<Heading, "id" | "text" | "depth">[];
  className?: string;
}) {
  const [current, setCurrent] = useState<string | null>(null);
  const items = headings.filter((heading) => heading.depth <= 3);

  useEffect(() => {
    const elements = items
      .map((item) => document.getElementById(item.id))
      .filter((element): element is HTMLElement => element !== null);
    if (elements.length === 0) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      let active: string | null = null;
      for (const element of elements) {
        if (element.getBoundingClientRect().top <= READING_LINE) active = element.id;
        else break;
      }
      setCurrent(active);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
    // The headings come from the cached page and don't change while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.map((item) => item.id).join(" ")]);

  if (items.length < 2) return null;

  return (
    <nav aria-label="On this page" className={className}>
      <h2 className="m-0 mb-2.5 font-sans text-[13px] font-semibold tracking-[0.06em] text-muted uppercase">
        On this page
      </h2>
      <ol className="m-0 flex list-none flex-col gap-0.5 p-0 text-[15px]">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              aria-current={current === item.id ? "location" : undefined}
              className={cn(
                "flex min-h-11 items-center rounded-lg px-2.5 py-2 text-text no-underline hover:bg-sunk",
                item.depth === 3 && "pl-6 text-sm",
                current === item.id && "bg-sunk font-semibold",
              )}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
