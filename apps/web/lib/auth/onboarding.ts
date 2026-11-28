import { randomInt } from "node:crypto";
import type { PrismaClient } from "@needcode/db";
import { usernameCandidates, validateUsername, type UsernameProblem } from "@/lib/username";

// First sign-in onboarding: a new user picks a unique username before they can write (#12).

export type OnboardingDb = Pick<PrismaClient, "user">;

export type AvailabilityResult =
  | { available: true; username: string }
  | { available: false; problem: UsernameProblem | "taken"; message: string };

export const TAKEN_MESSAGE = "That username is taken. Please pick another.";

/**
 * Whether `raw` is a valid username that nobody holds. Deleted accounts keep their username,
 * so it can't be reused to impersonate them.
 */
export async function checkUsernameAvailability(
  db: OnboardingDb,
  raw: unknown,
): Promise<AvailabilityResult> {
  const check = validateUsername(raw);
  if (!check.ok) return { available: false, problem: check.problem, message: check.message };
  const holder = await db.user.findUnique({
    where: { username: check.username },
    select: { id: true },
  });
  if (holder) return { available: false, problem: "taken", message: TAKEN_MESSAGE };
  return { available: true, username: check.username };
}

/**
 * A free username to prefill the form with, made from the user's Google name or email.
 * Returns null if every candidate is taken; the form then starts empty.
 */
export async function suggestUsername(
  db: OnboardingDb,
  user: { name?: string | null; email?: string | null },
): Promise<string | null> {
  // A few random numbers too, so a common name ("Rahul Sharma") still gets a suggestion.
  const extra = Array.from({ length: 4 }, () => randomInt(10, 10_000));
  const candidates = usernameCandidates(user, extra);
  const taken = await db.user.findMany({
    where: { username: { in: candidates } },
    select: { username: true },
  });
  const takenSet = new Set(taken.map((row) => row.username));
  return candidates.find((candidate) => !takenSet.has(candidate)) ?? null;
}

export type ClaimResult =
  | { ok: true; username: string }
  | { ok: false; problem: UsernameProblem | "taken" | "already_set"; message: string };

/** Prisma's unique-constraint error, matched by code so tests don't need the real client. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002"
  );
}

/**
 * Gives the user `raw` as their username. Only works once: changing a username later is #41.
 * The unique index decides races between two people claiming the same name at once.
 */
export async function claimUsername(
  db: OnboardingDb,
  userId: string,
  raw: unknown,
): Promise<ClaimResult> {
  const check = validateUsername(raw);
  if (!check.ok) return { ok: false, problem: check.problem, message: check.message };

  try {
    const { count } = await db.user.updateMany({
      where: { id: userId, username: null, bannedAt: null, deletedAt: null },
      data: { username: check.username },
    });
    if (count === 0) {
      return {
        ok: false,
        problem: "already_set",
        message: "You already have a username.",
      };
    }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, problem: "taken", message: TAKEN_MESSAGE };
    throw error;
  }
  return { ok: true, username: check.username };
}
