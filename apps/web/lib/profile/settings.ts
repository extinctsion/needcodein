import type { ThemePreference } from "@needcode/db";

// Validation for the settings form. Runs on the server: these values end up as links and text on
// a public page.

export const PROFILE_LIMITS = { name: 60, bio: 200, location: 60, url: 200 } as const;

export type ProfileSettings = {
  name: string | null;
  bio: string | null;
  location: string | null;
  websiteUrl: string | null;
  githubUrl: string | null;
  linkedinUrl: string | null;
  themePreference: ThemePreference;
};

export type SettingsField = Exclude<keyof ProfileSettings, "themePreference">;

export type ParseResult =
  | { ok: true; value: ProfileSettings }
  | { ok: false; errors: Partial<Record<SettingsField | "themePreference", string>> };

const THEME_PREFERENCES: readonly ThemePreference[] = ["SYSTEM", "LIGHT", "DARK"];

/** Trimmed text, with runs of whitespace (newlines too) collapsed. Empty becomes null. */
function text(value: FormDataEntryValue | null): string | null {
  const clean = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return clean || null;
}

/**
 * An http(s) URL, with "https://" added when it has no scheme. `hosts` limits it to one site and
 * its subdomains. Returns the normalised URL, or an error message.
 */
export function parseProfileUrl(
  raw: string,
  hosts?: readonly string[],
): { ok: true; url: string } | { ok: false; message: string } {
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, message: "Enter a valid web address." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, message: "Use a web address starting with https://." };
  }
  if (url.username || url.password) return { ok: false, message: "Enter a valid web address." };
  const host = url.hostname.toLowerCase();
  if (hosts && !hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
    return { ok: false, message: `Use a ${hosts[0]} address.` };
  }
  if (!hosts && !host.includes(".")) return { ok: false, message: "Enter a valid web address." };
  const href = url.href;
  if (href.length > PROFILE_LIMITS.url) {
    return { ok: false, message: `Keep it under ${PROFILE_LIMITS.url} characters.` };
  }
  return { ok: true, url: href };
}

const URL_FIELDS: { field: "websiteUrl" | "githubUrl" | "linkedinUrl"; hosts?: string[] }[] = [
  { field: "githubUrl", hosts: ["github.com"] },
  { field: "linkedinUrl", hosts: ["linkedin.com"] },
  { field: "websiteUrl" },
];

export function parseSettingsForm(form: FormData): ParseResult {
  const errors: Extract<ParseResult, { ok: false }>["errors"] = {};
  const value: ProfileSettings = {
    name: text(form.get("name")),
    bio: text(form.get("bio")),
    location: text(form.get("location")),
    websiteUrl: null,
    githubUrl: null,
    linkedinUrl: null,
    themePreference: "SYSTEM",
  };

  for (const field of ["name", "bio", "location"] as const) {
    const limit = PROFILE_LIMITS[field];
    if ((value[field]?.length ?? 0) > limit) errors[field] = `Keep it under ${limit} characters.`;
  }

  for (const { field, hosts } of URL_FIELDS) {
    const raw = text(form.get(field));
    if (!raw) continue;
    const parsed = parseProfileUrl(raw, hosts);
    if (parsed.ok) value[field] = parsed.url;
    else errors[field] = parsed.message;
  }

  const theme = form.get("themePreference");
  if (THEME_PREFERENCES.includes(theme as ThemePreference)) {
    value.themePreference = theme as ThemePreference;
  } else {
    errors.themePreference = "Pick a theme.";
  }

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };
}
