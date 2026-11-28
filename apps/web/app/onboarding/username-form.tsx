"use client";

import { useActionState, useEffect, useState } from "react";
import { Button, controlClasses } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  normalizeUsername,
  validateUsername,
} from "@/lib/username";
import { chooseUsername, type ChooseUsernameState } from "./actions";

type Status =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "available" }
  | { kind: "unavailable"; message: string }
  | { kind: "unknown" };

/** Wait this long after the last keystroke before asking the server. */
const CHECK_DELAY_MS = 300;

/**
 * Username picker with a live availability check. The rules are checked instantly in the
 * browser; whether a name is free is asked from the server. The server action checks everything
 * again on submit, so this is only for feedback.
 */
export function UsernameForm({ suggestion, next }: { suggestion: string; next: string }) {
  const [state, formAction, pending] = useActionState<ChooseUsernameState, FormData>(
    chooseUsername,
    {},
  );
  const [value, setValue] = useState(state.value ?? suggestion);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const username = normalizeUsername(value);
  const rules = validateUsername(value);

  useEffect(() => {
    if (!rules.ok) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus({ kind: "checking" });
      try {
        const response = await fetch(
          `/api/username-availability?username=${encodeURIComponent(username)}`,
          { signal: controller.signal, headers: { accept: "application/json" } },
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = (await response.json()) as
          { available: true } | { available: false; message: string };
        setStatus(
          result.available
            ? { kind: "available" }
            : { kind: "unavailable", message: result.message },
        );
      } catch (error) {
        if (controller.signal.aborted) return;
        console.warn("Username check failed:", error);
        // Can't tell right now: let them submit, and the server decides.
        setStatus({ kind: "unknown" });
      }
    }, CHECK_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [username, rules.ok]);

  // What to say under the field. A server error from the last submit wins until they type again.
  let message: string;
  let isProblem = false;
  if (state.error && state.value === value) {
    message = state.error;
    isProblem = true;
  } else if (!value) {
    message = "";
  } else if (!rules.ok) {
    message = rules.message;
    isProblem = true;
  } else if (status.kind === "unavailable") {
    message = status.message;
    isProblem = true;
  } else if (status.kind === "available") {
    message = `@${username} is available.`;
  } else if (status.kind === "checking") {
    message = "Checking…";
  } else {
    message = "";
  }

  const blocked =
    !rules.ok || status.kind === "unavailable" || (state.error && state.value === value);

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="username" className="text-sm font-semibold text-text">
          Username
        </label>
        <div className="flex items-stretch">
          <span
            aria-hidden="true"
            className="flex items-center rounded-l-control border border-r-0 border-border bg-sunk px-3 text-[15px] text-muted"
          >
            needcode.in/@
          </span>
          <input
            id="username"
            name="username"
            type="text"
            required
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="text"
            minLength={USERNAME_MIN_LENGTH}
            maxLength={USERNAME_MAX_LENGTH}
            value={value}
            onChange={(event) => {
              setValue(event.target.value.toLowerCase());
              setStatus({ kind: "idle" });
            }}
            aria-invalid={isProblem ? true : undefined}
            aria-describedby="username-rules username-status"
            className={cn(controlClasses, "h-11 min-w-0 flex-1 rounded-l-none px-3")}
          />
        </div>
        <p id="username-rules" className="text-[13px] text-muted">
          {USERNAME_MIN_LENGTH}–{USERNAME_MAX_LENGTH} characters: lowercase letters, digits and
          hyphens. It&apos;s your profile address, and it can&apos;t be changed yet.
        </p>
        <p
          id="username-status"
          role="status"
          aria-live="polite"
          className={cn(
            "min-h-5 text-[13px] font-medium",
            isProblem ? "text-accent-text" : "text-text",
          )}
        >
          {message}
        </p>
      </div>
      <Button type="submit" disabled={pending || !!blocked} className="w-full">
        {pending ? "Saving…" : "Continue"}
      </Button>
    </form>
  );
}
