import { cn } from "@/lib/cn";

/** The square mark. Colours follow the theme tokens (Clay tile, light or dark strokes). */
export function LogoMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={cn("flex-none", className)}
    >
      <rect width="64" height="64" rx="14" fill="var(--nc-accent)" />
      <path
        d="M20 45V19M20 31a12 12 0 0 1 24 0v14"
        fill="none"
        stroke="var(--nc-on-accent)"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="20" cy="46" r="6.5" fill="var(--nc-on-accent)" />
      <circle cx="44" cy="46" r="6.5" fill="var(--nc-on-accent)" />
      <circle cx="20" cy="16" r="5" fill="var(--nc-on-accent)" />
    </svg>
  );
}

/** "needcode" set in Source Serif 4, with "code" in the accent text colour. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-serif text-[26px] font-semibold tracking-[-0.02em]", className)}>
      need<span className="text-accent-text">code</span>
    </span>
  );
}
