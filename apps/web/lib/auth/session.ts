import type { PrismaClient, Role } from "@needcode/db";
import { SESSION_MAX_AGE_SECONDS } from "./cookies";
import { randomToken, sha256Hex } from "./tokens";

// Database sessions. The browser holds a random token; the `Session` row's ID is its SHA-256 hash,
// so a leaked database dump can't be replayed as cookies.

export type SessionDb = Pick<PrismaClient, "session">;

/** Only refresh `lastSeenAt` this often, so reads don't write on every request. */
const LAST_SEEN_INTERVAL_MS = 60 * 60 * 1000;

export type SessionUser = {
  id: string;
  username: string | null;
  name: string | null;
  avatarUrl: string | null;
  role: Role;
};

export type ValidSession = {
  sessionId: string;
  expiresAt: Date;
  user: SessionUser;
};

export type SessionMeta = { userAgent?: string | null; ip?: string | null };

export async function createSession(
  db: SessionDb,
  userId: string,
  meta: SessionMeta = {},
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken(32);
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000);
  await db.session.create({
    data: {
      id: sha256Hex(token),
      userId,
      app: "WEB",
      expiresAt,
      createdAt: now,
      lastSeenAt: now,
      userAgent: meta.userAgent?.slice(0, 512) ?? null,
      ip: meta.ip?.slice(0, 64) ?? null,
    },
  });
  return { token, expiresAt };
}

/**
 * Looks up the session for a cookie token. Returns null, and deletes the row where it exists,
 * when the session is unknown, expired, belongs to the admin app, or its user is banned or deleted.
 */
export async function validateSessionToken(
  db: SessionDb,
  token: string | undefined,
  now = new Date(),
): Promise<ValidSession | null> {
  // Our tokens are 43 base64url characters. Reject anything else without a query.
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const id = sha256Hex(token);

  const session = await db.session.findUnique({
    where: { id },
    select: {
      id: true,
      app: true,
      expiresAt: true,
      lastSeenAt: true,
      user: {
        select: {
          id: true,
          username: true,
          name: true,
          avatarUrl: true,
          role: true,
          bannedAt: true,
          deletedAt: true,
        },
      },
    },
  });
  if (!session || session.app !== "WEB") return null;

  if (session.expiresAt <= now || session.user.bannedAt || session.user.deletedAt) {
    await db.session.deleteMany({ where: { id } });
    return null;
  }

  if (now.getTime() - session.lastSeenAt.getTime() > LAST_SEEN_INTERVAL_MS) {
    await db.session.updateMany({ where: { id }, data: { lastSeenAt: now } });
  }

  const { id: userId, username, name, avatarUrl, role } = session.user;
  return {
    sessionId: id,
    expiresAt: session.expiresAt,
    user: { id: userId, username, name, avatarUrl, role },
  };
}

/** Signs out one browser. Safe to call with a missing or unknown token. */
export async function invalidateSessionToken(db: SessionDb, token: string | undefined) {
  if (!token) return;
  await db.session.deleteMany({ where: { id: sha256Hex(token) } });
}

/** "Sign out of all devices": removes every web session of the user. Admin sessions are untouched. */
export async function invalidateUserSessions(db: SessionDb, userId: string) {
  await db.session.deleteMany({ where: { userId, app: "WEB" } });
}
