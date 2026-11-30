import { readdirSync } from "node:fs";
import { RESERVED_SLUGS } from "@needcode/db/rules";
import { describe, expect, it } from "vitest";
import {
  RESERVED_USERNAMES,
  USERNAME_MAX_LENGTH,
  slugifyUsername,
  usernameCandidates,
  validateUsername,
} from "./username";

describe("validateUsername", () => {
  it.each(["ada", "ada-lovelace", "a1b", "007", "x".repeat(USERNAME_MAX_LENGTH)])(
    "accepts %s",
    (name) => {
      expect(validateUsername(name)).toEqual({ ok: true, username: name });
    },
  );

  it("trims and lowercases before checking, so names are unique case-insensitively", () => {
    expect(validateUsername("  Ada-Lovelace ")).toEqual({ ok: true, username: "ada-lovelace" });
  });

  it.each([
    ["", "required"],
    [undefined, "required"],
    [42, "required"],
    ["ab", "too_short"],
    ["x".repeat(USERNAME_MAX_LENGTH + 1), "too_long"],
    ["ada_l", "format"],
    ["ada.l", "format"],
    ["ada l", "format"],
    ["-ada", "format"],
    ["ada-", "format"],
    ["ada--l", "format"],
    ["adà", "format"],
    ["admin", "reserved"],
    ["Needcode", "reserved"],
    ["sign-in", "reserved"],
    ["deleted-user", "reserved"],
  ])("rejects %j as %s", (name, problem) => {
    expect(validateUsername(name)).toMatchObject({ ok: false, problem });
  });

  it("only reserves names that would otherwise be valid", () => {
    for (const name of RESERVED_USERNAMES) {
      expect(name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(name.length).toBeLessThanOrEqual(USERNAME_MAX_LENGTH);
    }
  });
});

describe("slugifyUsername", () => {
  it.each([
    ["Ada Lovelace", "ada-lovelace"],
    ["José Núñez", "jose-nunez"],
    ["  O'Brien--Smith!! ", "o-brien-smith"],
    ["ada.lovelace+news", "ada-lovelace-news"],
  ])("%s → %s", (input, expected) => {
    expect(slugifyUsername(input)).toBe(expected);
  });

  it("cuts long names at 30 characters without a trailing hyphen", () => {
    const slug = slugifyUsername("Alexandria Ocasio Bartholomew Montgomery")!;
    expect(slug.length).toBeLessThanOrEqual(USERNAME_MAX_LENGTH);
    expect(slug).not.toMatch(/-$/);
  });

  it("returns null when nothing usable is left", () => {
    expect(slugifyUsername("李")).toBeNull();
    expect(slugifyUsername("Al")).toBeNull();
    expect(slugifyUsername(null)).toBeNull();
  });
});

describe("usernameCandidates", () => {
  it("tries the name, then the email, then numbered versions", () => {
    expect(
      usernameCandidates({ name: "Ada Lovelace", email: "countess@example.com" }, [77]),
    ).toEqual([
      "ada-lovelace",
      "countess",
      "ada-lovelace-2",
      "ada-lovelace-3",
      "ada-lovelace-4",
      "ada-lovelace-77",
      "countess-2",
      "countess-3",
      "countess-4",
      "countess-77",
    ]);
  });

  it("skips reserved names and falls back to a generic base", () => {
    expect(usernameCandidates({ name: "Admin", email: "李@example.com" })).toEqual([
      "admin-2",
      "admin-3",
      "admin-4",
    ]);
    expect(usernameCandidates({})[0]).toBe("coder");
  });

  it("keeps numbered candidates within the length limit", () => {
    for (const candidate of usernameCandidates({ name: "x".repeat(40) }, [9999])) {
      expect(validateUsername(candidate).ok).toBe(true);
    }
  });
});

describe("RESERVED_SLUGS", () => {
  it("covers every top-level route, so no track slug can shadow one", () => {
    const routes = readdirSync(new URL("../app", import.meta.url), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !/^[[(_]/.test(entry.name))
      .map((entry) => entry.name);
    expect(routes.filter((route) => !RESERVED_SLUGS.has(route))).toEqual([]);
  });

  it("leaves the seeded track slugs to usernames only", () => {
    expect(RESERVED_SLUGS.has("system-design")).toBe(false);
    expect(validateUsername("system-design")).toMatchObject({ ok: false, problem: "reserved" });
  });
});
