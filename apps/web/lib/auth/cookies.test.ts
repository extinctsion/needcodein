import { describe, expect, it } from "vitest";
import {
  cookieOptions,
  decodeOAuthState,
  encodeOAuthState,
  isSecureContext,
  oauthCookieName,
  safeNextPath,
  sessionCookieName,
} from "./cookies";

describe("cookies", () => {
  it("uses __Host- cookies in production", () => {
    expect(isSecureContext({ NODE_ENV: "production" })).toBe(true);
    expect(isSecureContext({ NODE_ENV: "development" })).toBe(false);
    expect(sessionCookieName(true)).toBe("__Host-needcode_session");
    expect(oauthCookieName(true)).toBe("__Host-needcode_oauth");
    expect(sessionCookieName(false)).toBe("needcode_session");
  });

  it("sets httpOnly, SameSite=Lax, Path=/ and no Domain", () => {
    expect(cookieOptions(60, true)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60,
    });
  });

  it("round-trips the OAuth state and rejects junk", () => {
    const value = { state: "s", nonce: "n", codeVerifier: "v", next: "/write" };
    expect(decodeOAuthState(encodeOAuthState(value))).toEqual(value);
    expect(decodeOAuthState(undefined)).toBeNull();
    expect(decodeOAuthState("%%%")).toBeNull();
    expect(decodeOAuthState(Buffer.from('{"state":1}').toString("base64url"))).toBeNull();
  });
});

describe("safeNextPath", () => {
  it.each([
    ["/write", "/write"],
    ["/t/system-design?sort=top#x", "/t/system-design?sort=top#x"],
    ["/@ada", "/@ada"],
  ])("keeps %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    [null],
    [""],
    ["write"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["https://evil.example/"],
    ["/\t/evil.example"],
    ["/api/auth/sign-out"],
  ])("replaces %s with /", (input) => {
    expect(safeNextPath(input)).toBe("/");
  });
});
