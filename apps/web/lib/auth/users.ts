import type { PrismaClient, ThemePreference } from "@needcode/db";
import type { GoogleIdentity } from "./id-token";

export type UserDb = Pick<PrismaClient, "user">;

export type SignInResult =
  | {
      ok: true;
      userId: string;
      isNew: boolean;
      /** False until onboarding: the callback sends these users to choose a username first. */
      hasUsername: boolean;
      /** Saved in settings; applied to the theme cookie at sign-in. */
      theme: ThemePreference;
    }
  | { ok: false; reason: "banned" | "email_conflict" };

/**
 * Finds or creates the user for a verified Google identity, matched by Google's stable `sub`.
 * - Existing users get their email refreshed; name and avatar are only filled in when empty,
 *   so later profile edits are not overwritten.
 * - A row with the same email but no Google account yet (created by an admin) is linked.
 * - Banned users can't sign in. Deleted users have no `googleSub` left, so they start fresh.
 */
export async function upsertGoogleUser(
  db: UserDb,
  identity: GoogleIdentity,
): Promise<SignInResult> {
  const existing = await db.user.findUnique({
    where: { googleSub: identity.sub },
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      avatarUrl: true,
      bannedAt: true,
      deletedAt: true,
      themePreference: true,
    },
  });

  if (existing) {
    if (existing.bannedAt || existing.deletedAt) return { ok: false, reason: "banned" };
    const data: { email?: string; name?: string; avatarUrl?: string } = {};
    if (existing.email !== identity.email) {
      const clash = await db.user.findUnique({
        where: { email: identity.email },
        select: { id: true },
      });
      if (clash && clash.id !== existing.id) return { ok: false, reason: "email_conflict" };
      data.email = identity.email;
    }
    if (!existing.name && identity.name) data.name = identity.name;
    if (!existing.avatarUrl && identity.picture) data.avatarUrl = identity.picture;
    if (Object.keys(data).length > 0) {
      await db.user.update({ where: { id: existing.id }, data });
    }
    return {
      ok: true,
      userId: existing.id,
      isNew: false,
      hasUsername: !!existing.username,
      theme: existing.themePreference,
    };
  }

  const byEmail = await db.user.findUnique({
    where: { email: identity.email },
    select: {
      id: true,
      googleSub: true,
      username: true,
      name: true,
      avatarUrl: true,
      bannedAt: true,
      deletedAt: true,
      themePreference: true,
    },
  });
  if (byEmail) {
    if (byEmail.googleSub) return { ok: false, reason: "email_conflict" };
    if (byEmail.bannedAt || byEmail.deletedAt) return { ok: false, reason: "banned" };
    await db.user.update({
      where: { id: byEmail.id },
      data: {
        googleSub: identity.sub,
        ...(!byEmail.name && identity.name ? { name: identity.name } : {}),
        ...(!byEmail.avatarUrl && identity.picture ? { avatarUrl: identity.picture } : {}),
      },
    });
    return {
      ok: true,
      userId: byEmail.id,
      isNew: false,
      hasUsername: !!byEmail.username,
      theme: byEmail.themePreference,
    };
  }

  const created = await db.user.create({
    data: {
      googleSub: identity.sub,
      email: identity.email,
      name: identity.name,
      avatarUrl: identity.picture,
    },
    select: { id: true },
  });
  return { ok: true, userId: created.id, isNew: true, hasUsername: false, theme: "SYSTEM" };
}
