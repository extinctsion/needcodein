import { webcrypto } from "node:crypto";

// Verifies Google ID tokens (OpenID Connect Core §3.1.3.7) with WebCrypto, so no JWT library is needed.

export const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"] as const;
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

/** Allowed clock difference between us and Google, in seconds. */
const CLOCK_SKEW_SECONDS = 60;

export type GoogleIdentity = {
  sub: string;
  email: string;
  name: string | null;
  picture: string | null;
};

export class IdTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdTokenError";
  }
}

type JwtHeader = { alg?: unknown; kid?: unknown; typ?: unknown };

type JwtClaims = {
  iss?: unknown;
  aud?: unknown;
  azp?: unknown;
  sub?: unknown;
  exp?: unknown;
  iat?: unknown;
  nonce?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
  picture?: unknown;
};

/** Looks up the public key for a `kid`. Returns null when the key is unknown. */
export type KeyResolver = (kid: string) => Promise<webcrypto.CryptoKey | null>;

export type VerifyIdTokenOptions = {
  clientId: string;
  /** The nonce sent in the authorization request. */
  nonce: string;
  getKey: KeyResolver;
  /** Current time in seconds. Defaults to now. */
  now?: number;
};

function decodeJson<T>(segment: string): T {
  try {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as T;
  } catch {
    throw new IdTokenError("Malformed token");
  }
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/**
 * Checks the signature (RS256, key from Google's JWKS), issuer, audience, authorized party, expiry,
 * issue time, nonce and `email_verified`, then returns the identity. Throws `IdTokenError` otherwise.
 */
export async function verifyGoogleIdToken(
  token: string,
  { clientId, nonce, getKey, now = Math.floor(Date.now() / 1000) }: VerifyIdTokenOptions,
): Promise<GoogleIdentity> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => part === "")) {
    throw new IdTokenError("Malformed token");
  }
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];

  const header = decodeJson<JwtHeader>(headerPart);
  if (header.alg !== "RS256") throw new IdTokenError("Unexpected algorithm");
  if (typeof header.kid !== "string" || header.kid === "") throw new IdTokenError("Missing key ID");

  const key = await getKey(header.kid);
  if (!key) throw new IdTokenError("Unknown signing key");

  const valid = await webcrypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    Buffer.from(signaturePart, "base64url"),
    Buffer.from(`${headerPart}.${payloadPart}`),
  );
  if (!valid) throw new IdTokenError("Bad signature");

  const claims = decodeJson<JwtClaims>(payloadPart);

  if (!GOOGLE_ISSUERS.includes(claims.iss as (typeof GOOGLE_ISSUERS)[number])) {
    throw new IdTokenError("Wrong issuer");
  }
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(clientId)) throw new IdTokenError("Wrong audience");
  if (audiences.length > 1 && claims.azp !== clientId) {
    throw new IdTokenError("Wrong authorized party");
  }
  if (typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_SECONDS <= now) {
    throw new IdTokenError("Token expired");
  }
  if (typeof claims.iat !== "number" || claims.iat - CLOCK_SKEW_SECONDS > now) {
    throw new IdTokenError("Token issued in the future");
  }
  if (claims.nonce !== nonce) throw new IdTokenError("Wrong nonce");
  if (typeof claims.sub !== "string" || claims.sub === "")
    throw new IdTokenError("Missing subject");

  const email = optionalString(claims.email);
  if (!email) throw new IdTokenError("Missing email");
  if (claims.email_verified !== true) throw new IdTokenError("Email not verified");

  return {
    sub: claims.sub,
    email: email.toLowerCase(),
    name: optionalString(claims.name),
    picture: optionalString(claims.picture),
  };
}

type Jwk = webcrypto.JsonWebKey & { kid?: string };

let cachedKeys: {
  keys: Map<string, webcrypto.CryptoKey>;
  fetchedAt: number;
  expiresAt: number;
} | null = null;

/** Refetch at most this often for an unknown `kid`, so bogus tokens can't make us hammer Google. */
const MIN_REFETCH_MS = 60_000;

function maxAgeSeconds(cacheControl: string | null): number {
  const match = cacheControl?.match(/max-age=(\d+)/);
  return match ? Number(match[1]) : 3600;
}

async function fetchGoogleKeys(): Promise<Map<string, webcrypto.CryptoKey>> {
  const response = await fetch(GOOGLE_JWKS_URL, { cache: "no-store" });
  if (!response.ok) throw new IdTokenError(`Could not fetch Google keys (${response.status})`);
  const body = (await response.json()) as { keys?: Jwk[] };
  const keys = new Map<string, webcrypto.CryptoKey>();
  for (const jwk of body.keys ?? []) {
    if (!jwk.kid || jwk.kty !== "RSA") continue;
    const key = await webcrypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    keys.set(jwk.kid, key);
  }
  cachedKeys = {
    keys,
    fetchedAt: Date.now(),
    expiresAt: Date.now() + maxAgeSeconds(response.headers.get("cache-control")) * 1000,
  };
  return keys;
}

/**
 * Resolves a key from Google's JWKS, cached for as long as Google's `Cache-Control` allows.
 * An unknown `kid` refetches (at most once a minute), in case Google rotated its keys.
 */
export const googleKeyResolver: KeyResolver = async (kid) => {
  if (cachedKeys && cachedKeys.expiresAt > Date.now()) {
    const key = cachedKeys.keys.get(kid);
    if (key) return key;
    if (Date.now() - cachedKeys.fetchedAt < MIN_REFETCH_MS) return null;
  }
  return (await fetchGoogleKeys()).get(kid) ?? null;
};
