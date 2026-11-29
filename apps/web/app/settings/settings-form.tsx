"use client";

import { useActionState, useEffect } from "react";
import type { ThemePreference } from "@needcode/db";
import { Button, Input, Textarea } from "@/components/ui";
import { PROFILE_LIMITS, type ProfileSettings } from "@/lib/profile/settings";
import { THEME_CHANGE_EVENT, applyTheme, type Theme } from "@/lib/theme";
import { saveSettings, type SaveSettingsState } from "./actions";

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "SYSTEM", label: "Follow my device" },
  { value: "LIGHT", label: "Light" },
  { value: "DARK", label: "Dark" },
];

/** Edit profile and theme. The server action validates everything again. */
export function SettingsForm({ initial }: { initial: ProfileSettings }) {
  const [state, formAction, pending] = useActionState<SaveSettingsState, FormData>(
    saveSettings,
    {},
  );
  const errors = state.errors ?? {};
  // After a submit, React resets the form to these defaults: keep what was typed.
  const value = (field: keyof ProfileSettings) => state.values?.[field] ?? initial[field] ?? "";

  // The server set the cookie; repaint now instead of on the next page load.
  useEffect(() => {
    if (!state.saved) return;
    applyTheme(
      document.documentElement,
      String(state.values?.themePreference).toLowerCase() as Theme,
    );
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }, [state]);

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <Input
        label="Name"
        name="name"
        defaultValue={value("name")}
        maxLength={PROFILE_LIMITS.name}
        autoComplete="name"
        error={errors.name}
      />
      <Textarea
        label="Bio"
        name="bio"
        defaultValue={value("bio")}
        maxLength={PROFILE_LIMITS.bio}
        rows={3}
        hint={`What you work on, in a sentence or two. Up to ${PROFILE_LIMITS.bio} characters.`}
        error={errors.bio}
      />
      <Input
        label="Location"
        name="location"
        defaultValue={value("location")}
        maxLength={PROFILE_LIMITS.location}
        error={errors.location}
      />
      <Input
        label="GitHub"
        name="githubUrl"
        type="url"
        inputMode="url"
        placeholder="https://github.com/you"
        defaultValue={value("githubUrl")}
        error={errors.githubUrl}
      />
      <Input
        label="LinkedIn"
        name="linkedinUrl"
        type="url"
        inputMode="url"
        placeholder="https://www.linkedin.com/in/you"
        defaultValue={value("linkedinUrl")}
        error={errors.linkedinUrl}
      />
      <Input
        label="Website"
        name="websiteUrl"
        type="url"
        inputMode="url"
        placeholder="https://example.com"
        defaultValue={value("websiteUrl")}
        error={errors.websiteUrl}
      />

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 text-sm font-semibold">Theme</legend>
        {THEME_OPTIONS.map((option) => (
          <label key={option.value} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="radio"
              name="themePreference"
              value={option.value}
              defaultChecked={value("themePreference") === option.value}
              className="size-5 accent-accent"
            />
            {option.label}
          </label>
        ))}
        {errors.themePreference ? (
          <p className="m-0 text-[13px] font-medium text-accent-text">{errors.themePreference}</p>
        ) : null}
      </fieldset>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
        <p role="status" className="m-0 text-sm text-muted">
          {state.saved && !pending ? "Saved." : ""}
          {state.error ?? ""}
          {state.errors ? "Check the fields marked above." : ""}
        </p>
      </div>
    </form>
  );
}
