import { describe, expect, it } from "vitest";
import type { GoogleIdentity } from "./id-token";
import { upsertGoogleUser, type UserDb } from "./users";

type UserRow = {
  id: string;
  googleSub: string | null;
  email: string | null;
  username: string | null;
  name: string | null;
  avatarUrl: string | null;
  bannedAt: Date | null;
  deletedAt: Date | null;
  themePreference: "SYSTEM" | "LIGHT" | "DARK";
};

function fakeDb(rows: Partial<UserRow>[] = []) {
  const users: UserRow[] = rows.map((row, i) => ({
    id: `u${i + 1}`,
    googleSub: null,
    email: null,
    username: null,
    name: null,
    avatarUrl: null,
    bannedAt: null,
    deletedAt: null,
    themePreference: "SYSTEM",
    ...row,
  }));
  const user = {
    async findUnique({ where }: { where: Partial<UserRow> }) {
      const [key, value] = Object.entries(where)[0]!;
      return users.find((u) => u[key as keyof UserRow] === value) ?? null;
    },
    async update({ where, data }: { where: { id: string }; data: Partial<UserRow> }) {
      const row = users.find((u) => u.id === where.id)!;
      return Object.assign(row, data);
    },
    async create({ data }: { data: Partial<UserRow> }) {
      const row = {
        ...fakeDb().users[0],
        id: `u${users.length + 1}`,
        bannedAt: null,
        deletedAt: null,
        ...data,
      } as UserRow;
      users.push(row);
      return row;
    },
  };
  return { db: { user } as unknown as UserDb, users };
}

const identity: GoogleIdentity = {
  sub: "g-1",
  email: "ada@example.com",
  name: "Ada Lovelace",
  picture: "https://lh3.googleusercontent.com/a/ada",
};

describe("upsertGoogleUser", () => {
  it("creates a new user without a username (onboarding picks it)", async () => {
    const { db, users } = fakeDb();
    await expect(upsertGoogleUser(db, identity)).resolves.toEqual({
      ok: true,
      userId: "u1",
      isNew: true,
      hasUsername: false,
      theme: "SYSTEM",
    });
    expect(users[0]).toMatchObject({
      googleSub: "g-1",
      email: "ada@example.com",
      name: "Ada Lovelace",
    });
  });

  it("finds a returning user by Google subject and refreshes the email", async () => {
    const { db, users } = fakeDb([
      {
        googleSub: "g-1",
        email: "old@example.com",
        name: "Ada L.",
        username: "ada",
        themePreference: "DARK",
      },
    ]);
    await expect(upsertGoogleUser(db, identity)).resolves.toEqual({
      ok: true,
      userId: "u1",
      isNew: false,
      hasUsername: true,
      theme: "DARK",
    });
    expect(users[0]).toMatchObject({
      email: "ada@example.com",
      name: "Ada L.",
      avatarUrl: identity.picture,
    });
  });

  it("links an account created by email that has no Google subject yet", async () => {
    const { db, users } = fakeDb([{ email: "ada@example.com" }]);
    await expect(upsertGoogleUser(db, identity)).resolves.toEqual({
      ok: true,
      userId: "u1",
      isNew: false,
      hasUsername: false,
      theme: "SYSTEM",
    });
    expect(users[0]!.googleSub).toBe("g-1");
  });

  it("refuses an email that belongs to a different Google account", async () => {
    const { db } = fakeDb([{ googleSub: "g-other", email: "ada@example.com" }]);
    await expect(upsertGoogleUser(db, identity)).resolves.toEqual({
      ok: false,
      reason: "email_conflict",
    });

    const changed = fakeDb([
      { googleSub: "g-1", email: "old@example.com" },
      { googleSub: "g-2", email: "ada@example.com" },
    ]);
    await expect(upsertGoogleUser(changed.db, identity)).resolves.toEqual({
      ok: false,
      reason: "email_conflict",
    });
  });

  it("refuses banned users", async () => {
    const { db } = fakeDb([{ googleSub: "g-1", email: "ada@example.com", bannedAt: new Date() }]);
    await expect(upsertGoogleUser(db, identity)).resolves.toEqual({ ok: false, reason: "banned" });
  });
});
