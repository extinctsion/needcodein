"use client";

import { useLayoutEffect, useSyncExternalStore, type ComponentType } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import {
  THEME_CHANGE_EVENT as CHANGE_EVENT,
  applyTheme,
  parseThemeCookie,
  serializeThemeCookie,
  type Theme,
} from "@/lib/theme";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}
const getSnapshot = (): Theme => parseThemeCookie(document.cookie);
// The server can't read the cookie without making pages dynamic, so it renders "system"
// and React switches to the stored value right after hydration. The page colours are
// already correct by then: the inline script in <head> set them before paint.
const getServerSnapshot = (): Theme => "system";

function choose(next: Theme) {
  document.cookie = serializeThemeCookie(next, { secure: location.protocol === "https:" });
  applyTheme(document.documentElement, next);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

const options: { value: Theme; label: string; Icon: ComponentType<{ size?: number }> }[] = [
  { value: "system", label: "System", Icon: MonitorIcon },
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
];

/** Three-way theme switch: follow the system, light or dark. Saved in the `theme` cookie. */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  // In development, Strict Mode's remount resets <html> attributes and drops the one the
  // inline script set. Re-apply it before paint. A no-op in production.
  useLayoutEffect(() => {
    applyTheme(document.documentElement, parseThemeCookie(document.cookie));
  }, []);

  return (
    <fieldset className={cn("flex items-center gap-3", className)}>
      <legend className="sr-only">Theme</legend>
      <span aria-hidden="true" className="text-sm text-muted">
        Theme
      </span>
      <div className="flex rounded-control border border-border bg-sunk p-0.5">
        {options.map(({ value, label, Icon }) => (
          <label
            key={value}
            className={cn(
              "flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-sm",
              "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
              theme === value
                ? "bg-surface font-semibold text-text shadow-sm"
                : "text-muted hover:text-text",
            )}
          >
            <input
              type="radio"
              name="theme"
              value={value}
              checked={theme === value}
              onChange={() => choose(value)}
              className="sr-only"
            />
            <Icon size={16} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
