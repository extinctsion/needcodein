import { cn } from "@/lib/cn";

const sizes = {
  sm: "size-8 text-xs",
  md: "size-9 text-[13px]",
  lg: "size-10 text-sm",
  xl: "size-24 text-3xl",
} as const;

export type AvatarSize = keyof typeof sizes;

/** Up to two initials: "Riya Menon" → "RM", "needcode team" → "NT". */
export function initials(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  const last = words.at(-1);
  if (!first || !last) return "?";
  const letters = words.length === 1 ? [...first].slice(0, 2) : [[...first][0], [...last][0]];
  return letters.join("").toUpperCase();
}

type AvatarProps = {
  name: string | null | undefined;
  src?: string | null;
  size?: AvatarSize;
  /** `accent` is used for the signed-in user's own avatar in the header. */
  tone?: "neutral" | "accent";
  className?: string;
};

/**
 * A round avatar: the image if there is one, otherwise initials. It is decorative
 * (`aria-hidden`), because the name is always shown or labelled next to it.
 */
export function Avatar({ name, src, size = "md", tone = "neutral", className }: AvatarProps) {
  const classes = cn(
    "inline-flex flex-none items-center justify-center overflow-hidden rounded-full font-bold",
    tone === "accent" ? "bg-accent-soft text-accent-text" : "bg-sunk text-text",
    sizes[size],
    className,
  );

  if (src) {
    return (
      // Avatars come from Google or R2 and are tiny, so next/image adds little here.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" aria-hidden="true" className={cn(classes, "object-cover")} />
    );
  }
  return (
    <span aria-hidden="true" className={classes}>
      {initials(name)}
    </span>
  );
}
