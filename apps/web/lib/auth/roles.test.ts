import { describe, expect, it } from "vitest";
import {
  AuthError,
  assertOnboarded,
  assertRole,
  assertUser,
  hasRole,
  protectAction,
  withAuthErrors,
} from "./roles";
import type { SessionUser } from "./session";

const as = (role: SessionUser["role"]): SessionUser => ({
  id: `id-${role}`,
  username: role.toLowerCase(),
  name: null,
  avatarUrl: null,
  role,
});

describe("hasRole", () => {
  it.each([
    ["USER", "USER", true],
    ["USER", "REVIEWER", false],
    ["USER", "ADMIN", false],
    ["REVIEWER", "USER", true],
    ["REVIEWER", "REVIEWER", true],
    ["REVIEWER", "ADMIN", false],
    ["ADMIN", "USER", true],
    ["ADMIN", "REVIEWER", true],
    ["ADMIN", "ADMIN", true],
  ] as const)("%s meets %s: %s", (role, minimum, expected) => {
    expect(hasRole(as(role), minimum)).toBe(expected);
  });

  it("is false when signed out", () => {
    expect(hasRole(null, "USER")).toBe(false);
  });
});

describe("assertUser and assertRole", () => {
  it("throws 401 when signed out", () => {
    expect(() => assertUser(null)).toThrow(AuthError);
    try {
      assertRole(null, "USER");
    } catch (error) {
      expect(error).toMatchObject({ code: "unauthenticated", status: 401 });
    }
  });

  it("throws 403 when the role is too low", () => {
    try {
      assertRole(as("USER"), "REVIEWER");
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ code: "forbidden", status: 403 });
    }
  });

  it("returns the user when allowed", () => {
    expect(assertRole(as("ADMIN"), "REVIEWER").role).toBe("ADMIN");
    expect(assertUser(as("USER")).id).toBe("id-USER");
  });
});

describe("assertOnboarded", () => {
  it("throws 401 when signed out and 403 username_required without a username", () => {
    expect(() => assertOnboarded(null)).toThrow(expect.objectContaining({ status: 401 }));
    try {
      assertOnboarded({ ...as("ADMIN"), username: null });
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({
        code: "username_required",
        status: 403,
        message: "Choose a username to continue.",
      });
    }
  });

  it("returns the user once they have a username", () => {
    expect(assertOnboarded(as("USER")).username).toBe("user");
  });
});

describe("withAuthErrors", () => {
  it("turns auth errors into 401 and 403 JSON responses", async () => {
    const signedOut = withAuthErrors(async () => assertUser(null) && new Response("ok"));
    const response = await signedOut();
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: "unauthenticated" });

    const forbidden = withAuthErrors(
      async () => assertRole(as("USER"), "ADMIN") && new Response("ok"),
    );
    expect((await forbidden()).status).toBe(403);
  });

  it("passes successful responses and other errors through", async () => {
    const ok = withAuthErrors(async (value: string) => new Response(value));
    expect(await (await ok("hi")).text()).toBe("hi");

    const broken = withAuthErrors(async () => {
      throw new Error("boom");
    });
    await expect(broken()).rejects.toThrow("boom");
  });
});

describe("protectAction", () => {
  it("returns data, or a typed auth failure", async () => {
    await expect(protectAction(async () => 42)).resolves.toEqual({ ok: true, data: 42 });
    await expect(protectAction(async () => assertUser(null))).resolves.toEqual({
      ok: false,
      error: "unauthenticated",
      status: 401,
    });
    await expect(protectAction(async () => assertRole(as("USER"), "ADMIN"))).resolves.toEqual({
      ok: false,
      error: "forbidden",
      status: 403,
    });
    await expect(
      protectAction(async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });
});
