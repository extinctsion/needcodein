import { describe, expect, it } from "vitest";
import {
  TAKEN_MESSAGE,
  checkUsernameAvailability,
  claimUsername,
  suggestUsername,
  type OnboardingDb,
} from "./onboarding";

type Row = {
  id: string;
  username: string | null;
  bannedAt: Date | null;
  deletedAt: Date | null;
};

/** Just enough of Prisma's user delegate, with the unique index on `username`. */
function fakeDb(rows: Partial<Row>[] = []) {
  const users: Row[] = rows.map((row, i) => ({
    id: `u${i + 1}`,
    username: null,
    bannedAt: null,
    deletedAt: null,
    ...row,
  }));
  const user = {
    async findUnique({ where }: { where: { username: string } }) {
      return users.find((u) => u.username === where.username) ?? null;
    },
    async findMany({ where }: { where: { username: { in: string[] } } }) {
      return users.filter((u) => u.username && where.username.in.includes(u.username));
    },
    async updateMany({ where, data }: { where: Partial<Row>; data: { username: string } }) {
      const matches = users.filter((u) =>
        Object.entries(where).every(([key, value]) => u[key as keyof Row] === value),
      );
      if (matches.length && users.some((u) => u.username === data.username)) {
        throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      }
      for (const row of matches) row.username = data.username;
      return { count: matches.length };
    },
  };
  return { db: { user } as unknown as OnboardingDb, users };
}

describe("checkUsernameAvailability", () => {
  it("reports a free, valid name as available (normalised)", async () => {
    const { db } = fakeDb([{ username: "grace" }]);
    await expect(checkUsernameAvailability(db, " Ada ")).resolves.toEqual({
      available: true,
      username: "ada",
    });
  });

  it("reports taken names, including ones kept by deleted accounts", async () => {
    const { db } = fakeDb([{ username: "ada", deletedAt: new Date() }]);
    await expect(checkUsernameAvailability(db, "ADA")).resolves.toEqual({
      available: false,
      problem: "taken",
      message: TAKEN_MESSAGE,
    });
  });

  it("reports rule problems without asking the database", async () => {
    const { db } = fakeDb();
    await expect(checkUsernameAvailability(db, "admin")).resolves.toMatchObject({
      available: false,
      problem: "reserved",
    });
    await expect(checkUsernameAvailability(db, "a_b")).resolves.toMatchObject({
      problem: "format",
    });
  });
});

describe("suggestUsername", () => {
  it("suggests the name when it is free", async () => {
    const { db } = fakeDb();
    await expect(suggestUsername(db, { name: "Ada Lovelace" })).resolves.toBe("ada-lovelace");
  });

  it("moves on to the email and numbered names when taken", async () => {
    const { db } = fakeDb([{ username: "ada-lovelace" }]);
    await expect(
      suggestUsername(db, { name: "Ada Lovelace", email: "countess@example.com" }),
    ).resolves.toBe("countess");

    const busy = fakeDb([{ username: "ada-lovelace" }, { username: "countess" }]);
    await expect(
      suggestUsername(busy.db, { name: "Ada Lovelace", email: "countess@example.com" }),
    ).resolves.toBe("ada-lovelace-2");
  });
});

describe("claimUsername", () => {
  it("sets the username once", async () => {
    const { db, users } = fakeDb([{}]);
    await expect(claimUsername(db, "u1", "Ada")).resolves.toEqual({ ok: true, username: "ada" });
    expect(users[0]!.username).toBe("ada");

    await expect(claimUsername(db, "u1", "grace")).resolves.toMatchObject({
      ok: false,
      problem: "already_set",
    });
    expect(users[0]!.username).toBe("ada");
  });

  it("refuses a name someone else holds, whatever the case", async () => {
    const { db, users } = fakeDb([{ username: "ada" }, {}]);
    await expect(claimUsername(db, "u2", "ADA")).resolves.toEqual({
      ok: false,
      problem: "taken",
      message: TAKEN_MESSAGE,
    });
    expect(users[1]!.username).toBeNull();
  });

  it("validates on the server, whatever the form sent", async () => {
    const { db, users } = fakeDb([{}]);
    await expect(claimUsername(db, "u1", "root")).resolves.toMatchObject({ problem: "reserved" });
    await expect(claimUsername(db, "u1", "<script>")).resolves.toMatchObject({
      problem: "format",
    });
    expect(users[0]!.username).toBeNull();
  });

  it("doesn't give banned or deleted users a username", async () => {
    const { db } = fakeDb([{ bannedAt: new Date() }]);
    await expect(claimUsername(db, "u1", "ada")).resolves.toMatchObject({ ok: false });
  });

  it("rethrows database errors other than a unique clash", async () => {
    const { db } = fakeDb([{}]);
    (db.user as unknown as { updateMany: () => never }).updateMany = () => {
      throw new Error("connection lost");
    };
    await expect(claimUsername(db, "u1", "ada")).rejects.toThrow("connection lost");
  });
});
