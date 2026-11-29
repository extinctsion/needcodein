import { describe, expect, it } from "vitest";
import { parseProfileUrl, parseSettingsForm } from "./settings";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ themePreference: "SYSTEM", ...values })) {
    data.set(key, value);
  }
  return data;
}

describe("parseProfileUrl", () => {
  it("adds https:// and normalises", () => {
    expect(parseProfileUrl("github.com/ada", ["github.com"])).toEqual({
      ok: true,
      url: "https://github.com/ada",
    });
  });

  it("refuses other schemes, other sites and credentials", () => {
    expect(parseProfileUrl("javascript:alert(1)").ok).toBe(false);
    expect(parseProfileUrl("data:text/html,hi").ok).toBe(false);
    expect(parseProfileUrl("https://evil.com/github.com", ["github.com"]).ok).toBe(false);
    expect(parseProfileUrl("https://github.com.evil.com", ["github.com"]).ok).toBe(false);
    expect(parseProfileUrl("https://user:pw@example.com").ok).toBe(false);
    expect(parseProfileUrl("localhost").ok).toBe(false);
  });

  it("allows subdomains of the expected site", () => {
    expect(parseProfileUrl("https://in.linkedin.com/in/ada", ["linkedin.com"]).ok).toBe(true);
  });
});

describe("parseSettingsForm", () => {
  it("trims text, empties to null and keeps the theme", () => {
    expect(
      parseSettingsForm(
        form({
          name: "  Ada \n Lovelace ",
          bio: "",
          location: " London ",
          themePreference: "DARK",
        }),
      ),
    ).toEqual({
      ok: true,
      value: {
        name: "Ada Lovelace",
        bio: null,
        location: "London",
        websiteUrl: null,
        githubUrl: null,
        linkedinUrl: null,
        themePreference: "DARK",
      },
    });
  });

  it("reports every invalid field", () => {
    const result = parseSettingsForm(
      form({
        name: "x".repeat(61),
        githubUrl: "https://gitlab.com/ada",
        websiteUrl: "javascript:alert(1)",
        themePreference: "PINK",
      }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual([
      "githubUrl",
      "name",
      "themePreference",
      "websiteUrl",
    ]);
  });
});
