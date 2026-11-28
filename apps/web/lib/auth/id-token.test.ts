import { webcrypto } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { IdTokenError, verifyGoogleIdToken, type KeyResolver } from "./id-token";

const CLIENT_ID = "client-123.apps.googleusercontent.com";
const NONCE = "nonce-abc";
const NOW = 1_800_000_000;

let keys: webcrypto.CryptoKeyPair;
let otherKeys: webcrypto.CryptoKeyPair;

async function generate() {
  return webcrypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    false,
    ["sign", "verify"],
  );
}

beforeAll(async () => {
  keys = await generate();
  otherKeys = await generate();
});

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function validClaims(): Record<string, unknown> {
  return {
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    azp: CLIENT_ID,
    sub: "1234567890",
    iat: NOW - 10,
    exp: NOW + 3600,
    nonce: NONCE,
    email: "Ada@Example.com",
    email_verified: true,
    name: "Ada Lovelace",
    picture: "https://lh3.googleusercontent.com/a/photo",
  };
}

async function sign(
  claims: Record<string, unknown>,
  { header = { alg: "RS256", kid: "key-1", typ: "JWT" }, key = keys.privateKey } = {},
) {
  const input = `${b64(header)}.${b64(claims)}`;
  const signature = await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5", key, Buffer.from(input));
  return `${input}.${Buffer.from(signature).toString("base64url")}`;
}

const getKey: KeyResolver = async (kid) => (kid === "key-1" ? keys.publicKey : null);
const verify = (token: string) =>
  verifyGoogleIdToken(token, { clientId: CLIENT_ID, nonce: NONCE, getKey, now: NOW });

async function expectRejected(token: string, message: string) {
  await expect(verify(token)).rejects.toThrow(IdTokenError);
  await expect(verify(token)).rejects.toThrow(message);
}

describe("verifyGoogleIdToken", () => {
  it("accepts a valid token and normalises the email", async () => {
    await expect(verify(await sign(validClaims()))).resolves.toEqual({
      sub: "1234567890",
      email: "ada@example.com",
      name: "Ada Lovelace",
      picture: "https://lh3.googleusercontent.com/a/photo",
    });
  });

  it("accepts the issuer without https://", async () => {
    const token = await sign({ ...validClaims(), iss: "accounts.google.com" });
    await expect(verify(token)).resolves.toMatchObject({ sub: "1234567890" });
  });

  it("treats missing name and picture as null", async () => {
    const claims = { ...validClaims(), name: undefined, picture: undefined };
    await expect(verify(await sign(claims))).resolves.toMatchObject({ name: null, picture: null });
  });

  it("rejects malformed tokens", async () => {
    await expectRejected("not-a-jwt", "Malformed");
    await expectRejected("a.b.c", "Malformed");
  });

  it("rejects other algorithms, including alg=none", async () => {
    await expectRejected(
      await sign(validClaims(), { header: { alg: "none", kid: "key-1", typ: "JWT" } }),
      "algorithm",
    );
    await expectRejected(
      await sign(validClaims(), { header: { alg: "HS256", kid: "key-1", typ: "JWT" } }),
      "algorithm",
    );
  });

  it("rejects unknown keys and bad signatures", async () => {
    await expectRejected(
      await sign(validClaims(), { header: { alg: "RS256", kid: "nope", typ: "JWT" } }),
      "Unknown signing key",
    );
    await expectRejected(await sign(validClaims(), { key: otherKeys.privateKey }), "Bad signature");

    // Valid signature, payload swapped afterwards.
    const [header, , signature] = (await sign(validClaims())).split(".");
    const tampered = `${header}.${b64({ ...validClaims(), sub: "attacker" })}.${signature}`;
    await expectRejected(tampered, "Bad signature");
  });

  it("checks issuer, audience and authorized party", async () => {
    await expectRejected(await sign({ ...validClaims(), iss: "https://evil.example" }), "issuer");
    await expectRejected(await sign({ ...validClaims(), aud: "someone-else" }), "audience");
    await expectRejected(
      await sign({ ...validClaims(), aud: [CLIENT_ID, "other"], azp: "other" }),
      "authorized party",
    );
    await expect(
      verify(await sign({ ...validClaims(), aud: [CLIENT_ID, "other"] })),
    ).resolves.toBeTruthy();
  });

  it("checks expiry and issue time with a minute of clock skew", async () => {
    await expectRejected(await sign({ ...validClaims(), exp: NOW - 61 }), "expired");
    await expect(verify(await sign({ ...validClaims(), exp: NOW - 30 }))).resolves.toBeTruthy();
    await expectRejected(await sign({ ...validClaims(), exp: undefined }), "expired");
    await expectRejected(await sign({ ...validClaims(), iat: NOW + 120 }), "future");
  });

  it("checks the nonce", async () => {
    await expectRejected(await sign({ ...validClaims(), nonce: "replayed" }), "nonce");
    await expectRejected(await sign({ ...validClaims(), nonce: undefined }), "nonce");
  });

  it("needs a subject and a verified email", async () => {
    await expectRejected(await sign({ ...validClaims(), sub: "" }), "subject");
    await expectRejected(await sign({ ...validClaims(), email: undefined }), "email");
    await expectRejected(await sign({ ...validClaims(), email_verified: false }), "not verified");
    await expectRejected(await sign({ ...validClaims(), email_verified: "true" }), "not verified");
  });
});
