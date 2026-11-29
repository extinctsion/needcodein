/**
 * Theme preference: follow the system, or force light or dark.
 *
 * Before sign-in the choice lives in the `theme` cookie. It is read by a tiny inline script
 * in <head> (see `themeScript`), never by the server: reading cookies in the root layout
 * would make every page dynamic and break static article pages.
 *
 * Values mirror the `ThemePreference` enum in @needcode/db (`SYSTEM`, `LIGHT`, `DARK`),
 * lowercased. Settings saves the signed-in user's preference and sets this cookie; sign-in applies
 * a saved light or dark preference to it (see app/api/auth/google/callback).
 */
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = "theme";
/** Fired on `window` when the reader picks a theme (see components/theme-toggle.tsx). */
export const THEME_CHANGE_EVENT = "needcode:themechange";
/** One year, in seconds. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}

/** Reads the theme from a `document.cookie`-style string. Unknown values fall back to system. */
export function parseThemeCookie(cookieHeader: string | null | undefined): Theme {
  if (!cookieHeader) return "system";
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== THEME_COOKIE) continue;
    let value = rest.join("=");
    try {
      value = decodeURIComponent(value);
    } catch {
      return "system";
    }
    return isTheme(value) ? value : "system";
  }
  return "system";
}

/** The `Set-Cookie`/`document.cookie` string that stores a theme choice. */
export function serializeThemeCookie(theme: Theme, { secure = false } = {}): string {
  const base =
    theme === "system"
      ? `${THEME_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
      : `${THEME_COOKIE}=${theme}; Path=/; Max-Age=${THEME_COOKIE_MAX_AGE}; SameSite=Lax`;
  return secure ? `${base}; Secure` : base;
}

/**
 * Sets `data-theme` on <html> for an explicit choice, or removes it so CSS follows the system.
 * Only the values "light" and "dark" are ever written to the DOM.
 */
export function applyTheme(root: Pick<Element, "setAttribute" | "removeAttribute">, theme: Theme) {
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

/**
 * Inline script for <head>. Runs before first paint, so there is no flash of the wrong theme.
 * It is a constant: no user input is interpolated. Keep it in sync with `parseThemeCookie`.
 * When the CSP lands (#13), allow it with its hash or a nonce.
 */
export const themeScript = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)(?:;|$)/);if(m)document.documentElement.setAttribute("data-theme",m[1])}catch(e){}})()`;
