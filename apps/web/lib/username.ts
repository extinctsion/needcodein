// Username rules, shared by the onboarding form (instant feedback) and the server (the real check).
// Profiles live at /@username. Usernames are stored lowercase only, and the database enforces that
// with a CHECK constraint, so the unique index makes them unique case-insensitively.

import { RESERVED_SLUGS } from "@needcode/db/rules";

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;

/** Lowercase letters and digits, with single hyphens between them: `ada`, `ada-l`, `ada99`. */
const USERNAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The shared reserved words (see `RESERVED_SLUGS` in `@needcode/db/rules`), plus the seeded track
 * slugs: a profile named after a track would be confusing. Compared after lowercasing.
 */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  ...RESERVED_SLUGS,
  "dsa",
  "dsa-patterns",
  "system-design",
]);

export type UsernameProblem = "required" | "too_short" | "too_long" | "format" | "reserved";

export type UsernameCheck =
  { ok: true; username: string } | { ok: false; problem: UsernameProblem; message: string };

const MESSAGES: Record<UsernameProblem, string> = {
  required: "Choose a username.",
  too_short: `Use at least ${USERNAME_MIN_LENGTH} characters.`,
  too_long: `Use at most ${USERNAME_MAX_LENGTH} characters.`,
  format: "Use lowercase letters, digits and single hyphens. It can't start or end with a hyphen.",
  reserved: "That username is reserved. Please pick another.",
};

export function usernameMessage(problem: UsernameProblem): string {
  return MESSAGES[problem];
}

/** Trims and lowercases what the user typed. Validation runs on the result. */
export function normalizeUsername(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

/** Checks the rules only. Whether the name is free is a database question: see `lib/auth/onboarding`. */
export function validateUsername(raw: unknown): UsernameCheck {
  const username = normalizeUsername(raw);
  const fail = (problem: UsernameProblem): UsernameCheck => ({
    ok: false,
    problem,
    message: MESSAGES[problem],
  });
  if (!username) return fail("required");
  if (username.length < USERNAME_MIN_LENGTH) return fail("too_short");
  if (username.length > USERNAME_MAX_LENGTH) return fail("too_long");
  if (!USERNAME_PATTERN.test(username)) return fail("format");
  if (RESERVED_USERNAMES.has(username)) return fail("reserved");
  return { ok: true, username };
}

/**
 * Turns a display name (or an email's local part) into a valid username, or null when nothing
 * usable is left. "Ada Lovelace" → "ada-lovelace", "José Núñez" → "jose-nunez".
 * The result may still be taken or reserved; `suggestUsername` deals with that.
 */
export function slugifyUsername(source: string | null | undefined): string | null {
  if (!source) return null;
  let slug = source
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip accents left over by NFKD
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length > USERNAME_MAX_LENGTH) {
    slug = slug.slice(0, USERNAME_MAX_LENGTH).replace(/-+$/, "");
  }
  return slug.length >= USERNAME_MIN_LENGTH ? slug : null;
}

/**
 * Candidate usernames for a new user, best first: from their name, then their email,
 * then the same with a number on the end. All candidates pass `validateUsername`.
 */
export function usernameCandidates(
  { name, email }: { name?: string | null; email?: string | null },
  extraNumbers: readonly number[] = [],
): string[] {
  const bases = [slugifyUsername(name), slugifyUsername(email?.split("@")[0])].filter(
    (base): base is string => !!base,
  );
  if (bases.length === 0) bases.push("coder");

  const candidates: string[] = [];
  const add = (candidate: string) => {
    if (validateUsername(candidate).ok && !candidates.includes(candidate)) {
      candidates.push(candidate);
    }
  };
  for (const base of bases) add(base);
  for (const base of bases) {
    for (const n of [...[2, 3, 4], ...extraNumbers]) {
      const suffix = `-${n}`;
      add(`${base.slice(0, USERNAME_MAX_LENGTH - suffix.length).replace(/-+$/, "")}${suffix}`);
    }
  }
  return candidates;
}
