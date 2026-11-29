import { mkdir, writeFile } from "node:fs/promises";
import { getDb } from "@needcode/db";
import { sessionCookieName } from "../lib/auth/cookies";
import { createSession } from "../lib/auth/session";

/** Signs in the seeded writer `riya` by creating a session row, as Google sign-in would. */
export default async function globalSetup() {
  const db = getDb();
  const user = await db.user.findUniqueOrThrow({ where: { username: "riya" } });
  const { token, expiresAt } = await createSession(db, user.id, { userAgent: "playwright" });
  await mkdir("e2e/.auth", { recursive: true });
  await writeFile(
    "e2e/.auth/writer.json",
    JSON.stringify({
      cookies: [
        {
          // `next start` runs with NODE_ENV=production, so the cookie has the __Host- prefix.
          name: sessionCookieName(true),
          value: token,
          domain: "localhost",
          path: "/",
          expires: Math.floor(expiresAt.getTime() / 1000),
          httpOnly: true,
          secure: true,
          sameSite: "Lax",
        },
      ],
      origins: [],
    }),
  );
}
