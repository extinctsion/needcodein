"use server";

import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@needcode/db";
import { articleTags } from "@/lib/articles/public";
import { protectAction } from "@/lib/auth/roles";
import { cookieOptions, sessionCookieName } from "@/lib/auth/cookies";
import { requireOnboardedUser } from "@/lib/auth/server";
import { deleteAccount } from "@/lib/profile/delete-account";
import { profileTags } from "@/lib/profile/public";
import { parseSettingsForm, type ParseResult } from "@/lib/profile/settings";
import { routes } from "@/lib/routes";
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

export type DeleteAccountState = { error?: string };

/** Deletes the signed-in account once they type their username to confirm. See docs/profile.md. */
export async function deleteMyAccount(
  _previous: DeleteAccountState,
  form: FormData,
): Promise<DeleteAccountState> {
  const confirm = String(form.get("confirm") ?? "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  const result = await protectAction(async () => {
    const user = await requireOnboardedUser();
    if (confirm !== user.username) return null;
    await deleteAccount(getDb(), user.id);
    // Their articles, comments and the feed now show "Deleted user"; the profile is gone.
    updateTag(articleTags.user(user.id));
    updateTag(articleTags.feed);
    updateTag(profileTags.path(user.username));
    return user;
  });
  if (!result.ok) return { error: "Your session has ended. Please sign in again." };
  if (!result.data) return { error: "Type your username exactly to confirm." };

  const jar = await cookies();
  // Same attributes as when set: `__Host-` cookies are only cleared by a Secure Set-Cookie.
  jar.set(sessionCookieName(), "", cookieOptions(0));
  redirect(routes.home);
}
