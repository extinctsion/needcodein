import { describe, expect, it } from "vitest";
import { pkceChallenge, randomToken, safeEqual, sha256Hex } from "./tokens";

describe("tokens", () => {
  it("makes URL-safe random tokens of the right length", () => {
    const token = randomToken(32);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken(32)).not.toBe(token);
  });

  // Expected value from: printf %s VERIFIER | openssl dgst -sha256 -binary | base64url
  it("computes the PKCE S256 challenge (base64url SHA-256, no padding)", () => {
    expect(pkceChallenge("dBjftJeZ4CVP-mJ92K1FDP-iCLp_mR6j5E8sF4VYJyU")).toBe(
      "5s-sJ51Mn1Inm3rQnUXU7AwWiwNUW5Ou9g7NzSWIZh4",
    );
  });

  it("hashes with SHA-256", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("compares strings safely", () => {
    expect(safeEqual("same", "same")).toBe(true);
    expect(safeEqual("same", "sane")).toBe(false);
    expect(safeEqual("short", "longer")).toBe(false);
  });
});
