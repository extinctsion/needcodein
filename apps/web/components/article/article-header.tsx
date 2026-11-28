import Image from "next/image";
import type { ReactNode } from "react";
import { Tag } from "@/components/ui";
import { cn } from "@/lib/cn";

type Props = {
  title: string;
  coverUrl?: string | null;
  tags?: readonly string[];
  /** `h1` on the article page; the editor preview uses `h2` because the page has its own h1. */
  as?: "h1" | "h2";
  /** Shown in place of an empty title (the editor preview). */
  titlePlaceholder?: string;
  /** Tags link to their pages. Off in the editor preview, where leaving would be a surprise. */
  linkTags?: boolean;
  /** Above the title: the breadcrumb on the article page. */
  before?: ReactNode;
  /** Below the tags: the byline on the article page. */
  after?: ReactNode;
  className?: string;
};

/**
 * Cover image, title and tags at the top of an article. The article page and the editor
 * preview both use it, so a preview looks like the published article.
 */
export function ArticleHeader({
  title,
  coverUrl,
  tags = [],
  as: Heading = "h1",
  titlePlaceholder = "Untitled",
  linkTags = false,
  before,
  after,
  className,
}: Props) {
  return (
    <header className={cn("flex flex-col gap-5", className)}>
      {coverUrl ? (
        <div className="relative aspect-[1000/420] w-full overflow-hidden rounded-card bg-sunk">
          <Image
            src={coverUrl}
            alt=""
            fill
            priority={Heading === "h1"}
            sizes="(min-width: 1024px) 760px, 100vw"
            className="object-cover"
          />
        </div>
      ) : null}
      {before}
      <Heading
        className={cn(
          "m-0 text-[32px] leading-[1.12] font-semibold tracking-[-0.015em] sm:text-[46px]",
          !title && "text-muted",
        )}
      >
        {title || titlePlaceholder}
      </Heading>
      {tags.length > 0 ? (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Tags">
          {tags.map((tag) => (
            <li key={tag}>
              {linkTags ? (
                <Tag slug={tag} />
              ) : (
                <span className="inline-flex rounded-md bg-sunk px-2 py-1 text-[13px] text-muted">
                  #{tag}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {after}
    </header>
  );
}
