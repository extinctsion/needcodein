import Image from "next/image";
import { cn } from "@/lib/cn";

type Props = {
  title: string;
  coverUrl?: string | null;
  tags?: readonly string[];
  /** `h1` on the article page; the editor preview uses `h2` because the page has its own h1. */
  as?: "h1" | "h2";
  /** Shown in place of an empty title (the editor preview). */
  titlePlaceholder?: string;
  className?: string;
};

/**
 * Cover image, title and tags at the top of an article. The editor preview uses it now and the
 * article page (#18) should too, so a preview looks like the published article.
 */
export function ArticleHeader({
  title,
  coverUrl,
  tags = [],
  as: Heading = "h1",
  titlePlaceholder = "Untitled",
  className,
}: Props) {
  return (
    <header className={cn("flex flex-col gap-4", className)}>
      {coverUrl ? (
        <div className="relative aspect-[1000/420] w-full overflow-hidden rounded-card bg-sunk">
          <Image
            src={coverUrl}
            alt=""
            fill
            sizes="(min-width: 1024px) 760px, 100vw"
            className="object-cover"
          />
        </div>
      ) : null}
      <Heading
        className={cn(
          "m-0 text-[32px] leading-[1.15] font-semibold sm:text-[40px]",
          !title && "text-muted",
        )}
      >
        {title || titlePlaceholder}
      </Heading>
      {tags.length > 0 ? (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Tags">
          {tags.map((tag) => (
            <li key={tag} className="rounded-md bg-sunk px-2 py-1 text-[13px] text-muted">
              #{tag}
            </li>
          ))}
        </ul>
      ) : null}
    </header>
  );
}
