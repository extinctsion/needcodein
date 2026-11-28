import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  applyTheme,
  parseThemeCookie,
  serializeThemeCookie,
  THEME_COOKIE_MAX_AGE,
  themeScript,
} from "./theme";

describe("parseThemeCookie", () => {
  it("defaults to system", () => {
    expect(parseThemeCookie(undefined)).toBe("system");
    expect(parseThemeCookie("")).toBe("system");
    expect(parseThemeCookie("other=1")).toBe("system");
  });

  it("reads light and dark among other cookies", () => {
    expect(parseThemeCookie("a=1; theme=dark; b=2")).toBe("dark");
    expect(parseThemeCookie("theme=light")).toBe("light");
  });

  it("ignores unknown or malformed values", () => {
    expect(parseThemeCookie("theme=purple")).toBe("system");
    expect(parseThemeCookie("theme=%E0%A4%A")).toBe("system");
    expect(parseThemeCookie("mytheme=dark")).toBe("system");
  });
});

describe("serializeThemeCookie", () => {
  it("stores an explicit choice for a year", () => {
    expect(serializeThemeCookie("dark")).toBe(
      `theme=dark; Path=/; Max-Age=${THEME_COOKIE_MAX_AGE}; SameSite=Lax`,
    );
  });

  it("clears the cookie for system and adds Secure on https", () => {
    expect(serializeThemeCookie("system", { secure: true })).toBe(
      "theme=; Path=/; Max-Age=0; SameSite=Lax; Secure",
    );
  });
});

describe("applyTheme", () => {
  it("sets or removes data-theme", () => {
    const attrs = new Map<string, string>();
    const root = {
      setAttribute: (k: string, v: string) => void attrs.set(k, v),
      removeAttribute: (k: string) => void attrs.delete(k),
    };
    applyTheme(root, "dark");
    expect(attrs.get("data-theme")).toBe("dark");
    applyTheme(root, "system");
    expect(attrs.has("data-theme")).toBe(false);
  });
});

describe("themeScript", () => {
  function run(cookie: string) {
    const attrs: Record<string, string> = {};
    const document = {
      cookie,
      documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) },
    };
    runInNewContext(themeScript, { document });
    return attrs["data-theme"];
  }

  it("agrees with parseThemeCookie", () => {
    for (const cookie of [
      "",
      "theme=dark",
      "a=1; theme=light",
      "theme=purple",
      "xtheme=dark",
      "theme=darker",
    ]) {
      const parsed = parseThemeCookie(cookie);
      expect(run(cookie)).toBe(parsed === "system" ? undefined : parsed);
    }
  });

  it("never throws, even without a usable document", () => {
    expect(() => runInNewContext(themeScript, {})).not.toThrow();
  });
});
