import { describe, expect, it } from "vitest";
import { SESSION_MAX_AGE_SECONDS } from "./cookies";
import {
  createSession,
  invalidateSessionToken,
  invalidateUserSessions,
  validateSessionToken,
  type SessionDb,
} from "./session";
import { sha256Hex } from "./tokens";

type Row = {
  id: string;
  userId: string;
  app: "WEB" | "ADMIN";
  expiresAt: Date;
  createdAt: Date;
  lastSeenAt: Date;
  userAgent: string | null;
  ip: string | null;
};
type UserRow = {
  id: string;
  username: string | null;
  name: string | null;
  avatarUrl: string | null;
  role: "USER" | "REVIEWER" | "ADMIN";
  bannedAt: Date | null;
  deletedAt: Date | null;
};

/** Just enough of `prisma.session` for these helpers. */
function fakeDb() {
  const sessions = new Map<string, Row>();
  const users = new Map<string, UserRow>([
    [
      "u1",
      {
        id: "u1",
        username: "ada",
        name: "Ada",
        avatarUrl: null,
        role: "USER",
        bannedAt: null,
        deletedAt: null,
      },
    ],
    [
      "u2",
      {
        id: "u2",
        username: "alan",
        name: "Alan",
        avatarUrl: null,
        role: "ADMIN",
        bannedAt: null,
        deletedAt: null,
      },
    ],
  ]);
  const matches = (row: Row, where: Partial<Row>) =>
    Object.entries(where).every(([key, value]) => row[key as keyof Row] === value);

  const session = {
    async create({ data }: { data: Row }) {
      sessions.set(data.id, { ...data });
      return data;
    },
    async findUnique({ where }: { where: { id: string } }) {
      const row = sessions.get(where.id);
      return row ? { ...row, user: { ...users.get(row.userId)! } } : null;
    },
    async deleteMany({ where }: { where: Partial<Row> }) {
      let count = 0;
      for (const [id, row] of sessions) {
        if (!matches(row, where)) continue;
        sessions.delete(id);
        count++;
      }
      return { count };
    },
    async updateMany({ where, data }: { where: Partial<Row>; data: Partial<Row> }) {
      let count = 0;
      for (const row of sessions.values()) {
        if (!matches(row, where)) continue;
        Object.assign(row, data);
        count++;
      }
      return { count };
    },
  };
  return { db: { session } as unknown as SessionDb, sessions, users };
}

const NOW = new Date("2026-12-01T12:00:00Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);

describe("sessions", () => {
  it("stores only the hash of the token, with a 30-day expiry", async () => {
    const { db, sessions } = fakeDb();
    const { token, expiresAt } = await createSession(
      db,
      "u1",
      { userAgent: "Firefox", ip: "1.2.3.4" },
      NOW,
    );

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sessions.has(token)).toBe(false);
    const row = sessions.get(sha256Hex(token));
    expect(row).toMatchObject({ userId: "u1", app: "WEB", userAgent: "Firefox", ip: "1.2.3.4" });
    expect(expiresAt.getTime() - NOW.getTime()).toBe(SESSION_MAX_AGE_SECONDS * 1000);
  });

  it("validates a fresh session and returns a narrow user", async () => {
    const { db } = fakeDb();
    const { token } = await createSession(db, "u1", {}, NOW);
    const session = await validateSessionToken(db, token, later(1000));
    expect(session?.user).toEqual({
      id: "u1",
      username: "ada",
      name: "Ada",
      avatarUrl: null,
      role: "USER",
    });
  });

  it("rejects missing, malformed and tampered tokens", async () => {
    const { db } = fakeDb();
    const { token } = await createSession(db, "u1", {}, NOW);
    expect(await validateSessionToken(db, undefined, NOW)).toBeNull();
    expect(await validateSessionToken(db, "short", NOW)).toBeNull();
    const flipped = (token[0] === "A" ? "B" : "A") + token.slice(1);
    expect(await validateSessionToken(db, flipped, NOW)).toBeNull();
    // The raw hash, as stored in the database, is not a valid cookie either.
    expect(await validateSessionToken(db, sha256Hex(token), NOW)).toBeNull();
  });

  it("rejects and deletes expired sessions", async () => {
    const { db, sessions } = fakeDb();
    const { token } = await createSession(db, "u1", {}, NOW);
    expect(await validateSessionToken(db, token, later(SESSION_MAX_AGE_SECONDS * 1000))).toBeNull();
    expect(sessions.size).toBe(0);
  });

  it("rejects sessions of banned or deleted users", async () => {
    const { db, sessions, users } = fakeDb();
    const { token } = await createSession(db, "u1", {}, NOW);
    users.get("u1")!.bannedAt = NOW;
    expect(await validateSessionToken(db, token, NOW)).toBeNull();
    expect(sessions.size).toBe(0);

    const second = await createSession(db, "u2", {}, NOW);
    users.get("u2")!.deletedAt = NOW;
    expect(await validateSessionToken(db, second.token, NOW)).toBeNull();
  });

  it("does not accept admin-app sessions on the public site", async () => {
    const { db, sessions } = fakeDb();
    const { token } = await createSession(db, "u2", {}, NOW);
    sessions.get(sha256Hex(token))!.app = "ADMIN";
    expect(await validateSessionToken(db, token, NOW)).toBeNull();
  });

  it("refreshes lastSeenAt at most once an hour", async () => {
    const { db, sessions } = fakeDb();
    const { token } = await createSession(db, "u1", {}, NOW);
    const row = sessions.get(sha256Hex(token))!;
    await validateSessionToken(db, token, later(30 * 60 * 1000));
    expect(row.lastSeenAt).toEqual(NOW);
    await validateSessionToken(db, token, later(61 * 60 * 1000));
    expect(row.lastSeenAt).toEqual(later(61 * 60 * 1000));
  });

  it("signs out one device, or all web sessions of the user", async () => {
    const { db, sessions } = fakeDb();
    const a = await createSession(db, "u1", {}, NOW);
    const b = await createSession(db, "u1", {}, NOW);
    const other = await createSession(db, "u2", {}, NOW);
    const admin = await createSession(db, "u1", {}, NOW);
    sessions.get(sha256Hex(admin.token))!.app = "ADMIN";

    await invalidateSessionToken(db, a.token);
    expect(await validateSessionToken(db, a.token, NOW)).toBeNull();
    expect(await validateSessionToken(db, b.token, NOW)).not.toBeNull();

    await invalidateUserSessions(db, "u1");
    expect(await validateSessionToken(db, b.token, NOW)).toBeNull();
    expect(await validateSessionToken(db, other.token, NOW)).not.toBeNull();
    expect(sessions.has(sha256Hex(admin.token))).toBe(true);

    await expect(invalidateSessionToken(db, undefined)).resolves.toBeUndefined();
  });
});
