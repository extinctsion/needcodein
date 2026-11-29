"use server";

import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { getDb } from "@needcode/db";
import { articleTags } from "@/lib/articles/public";
import { protectAction } from "@/lib/auth/roles";
import { requireOnboardedUser } from "@/lib/auth/server";
import { profileTags } from "@/lib/profile/public";
import { parseSettingsForm, type ParseResult } from "@/lib/profile/settings";
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE } from "@/lib/theme";

export type SaveSettingsState = {
  saved?: boolean;
  error?: string;
  errors?: Extract<ParseResult, { ok: false }>["errors"];
  /** What was submitted, so the form keeps it after React resets it. */
  values?: Record<string, string>;
};

/** Saves the profile and theme. Everything is validated again here; the form only helps. */
export async function saveSettings(
  _previous: SaveSettingsState,
  form: FormData,
): Promise<SaveSettingsState> {
  const values = Object.fromEntries(
    [...form.entries()].flatMap(([key, value]) =>
      typeof value === "string" && !key.startsWith("$") ? [[key, value]] : [],
    ),
  );
  const parsed = parseSettingsForm(form);
  if (!parsed.ok) return { errors: parsed.errors, values };

  const result = await protectAction(async () => {
    const user = await requireOnboardedUser();
    await getDb().user.update({ where: { id: user.id }, data: parsed.value });
    // The profile page and the author box on their articles show this at once.
    updateTag(articleTags.user(user.id));
    updateTag(profileTags.path(user.username));
    return user;
  });
  if (!result.ok) return { error: "Your session has ended. Please sign in again.", values };

  // Apply the theme on this device too. "System" clears the cookie, as the theme toggle does.
  const theme = parsed.value.themePreference.toLowerCase();
  const jar = await cookies();
  if (theme === "system") jar.delete(THEME_COOKIE);
  else {
    jar.set(THEME_COOKIE, theme, {
      path: "/",
      maxAge: THEME_COOKIE_MAX_AGE,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }
  return { saved: true, values };
}
