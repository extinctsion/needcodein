// Database tests: run only when TEST_DATABASE_URL points at a migrated, disposable database.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "./client";
import type { PrismaClient } from "./generated/prisma/client";
import { createNotification } from "./notifications";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("createNotification", () => {
  let db: PrismaClient;
  const run = randomUUID().slice(0, 8);

  beforeAll(() => {
    db = createPrismaClient(url);
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it("creates the notification, but never for the recipient's own action", async () => {
    const user = await db.user.create({ data: { email: `n${run}@example.com` } });
    const payload = { actorId: "someone-else" };

    expect(await createNotification(db, { userId: user.id, type: "NEW_FOLLOWER", payload })).toBe(
      true,
    );
    expect(
      await createNotification(db, {
        userId: user.id,
        type: "NEW_FOLLOWER",
        payload,
        actorId: user.id,
      }),
    ).toBe(false);

    const rows = await db.notification.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "NEW_FOLLOWER", payload, readAt: null });
  });
});
