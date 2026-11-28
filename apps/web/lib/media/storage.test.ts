import { createHash, createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MEDIA_CACHE_CONTROL, R2Storage, mediaConfig, publicMediaUrl } from "./storage";

const env = {
  R2_ACCOUNT_ID: "abc123",
  R2_ACCESS_KEY_ID: "AKIDEXAMPLE",
  R2_SECRET_ACCESS_KEY: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
  R2_BUCKET: "needcode-media",
  R2_PUBLIC_URL: "https://media.needcode.in/",
};

describe("mediaConfig", () => {
  it("reads R2 settings and derives the S3 endpoint", () => {
    expect(mediaConfig(env)).toEqual({
      accountId: "abc123",
      accessKeyId: "AKIDEXAMPLE",
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      bucket: "needcode-media",
      publicUrl: "https://media.needcode.in",
      endpoint: "https://abc123.r2.cloudflarestorage.com",
    });
    expect(mediaConfig({ ...env, R2_ENDPOINT: "http://localhost:9000/" })?.endpoint).toBe(
      "http://localhost:9000",
    );
  });

  it("is null when anything is missing or malformed", () => {
    expect(mediaConfig({})).toBeNull();
    expect(mediaConfig({ ...env, R2_SECRET_ACCESS_KEY: "" })).toBeNull();
    expect(mediaConfig({ ...env, R2_ACCOUNT_ID: "abc.evil.com" })).toBeNull();
    expect(mediaConfig({ ...env, R2_BUCKET: "../x" })).toBeNull();
  });

  it("builds public URLs", () => {
    expect(publicMediaUrl(mediaConfig(env)!, "images/a.png")).toBe(
      "https://media.needcode.in/images/a.png",
    );
  });
});

/**
 * An independent SigV4 query-string check (AWS "Authenticating Requests: Using Query Parameters"),
 * written from the spec rather than with aws4fetch, so the test catches a signing mistake.
 */
function expectedSignature(
  url: URL,
  method: string,
  headers: Record<string, string>,
  secret: string,
) {
  const params = [...url.searchParams.entries()]
    .filter(([k]) => k !== "X-Amz-Signature")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const enc = (s: string) =>
    encodeURIComponent(s).replace(
      /[!'()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  const query = params.map(([k, v]) => `${enc(k)}=${enc(v)}`).join("&");
  const all: Record<string, string> = { ...headers, host: url.host };
  const signed = url.searchParams.get("X-Amz-SignedHeaders")!.split(";");
  const canonicalHeaders = signed.map((h) => `${h}:${all[h]!.trim()}\n`).join("");
  const canonicalRequest = [
    method,
    url.pathname,
    query,
    canonicalHeaders,
    signed.join(";"),
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const date = url.searchParams.get("X-Amz-Date")!;
  const scope = url.searchParams.get("X-Amz-Credential")!.split("/").slice(1).join("/");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    date,
    scope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const [day, region, service] = scope.split("/");
  let key: Buffer = createHmac("sha256", `AWS4${secret}`).update(day!).digest();
  for (const part of [region!, service!, "aws4_request"])
    key = createHmac("sha256", key).update(part).digest();
  return createHmac("sha256", key).update(stringToSign).digest("hex");
}

describe("R2Storage.presignPut", () => {
  const storage = new R2Storage(mediaConfig(env)!, () => new Date("2026-11-28T19:00:00.000Z"));

  it("signs a path-style PUT that fixes type, exact size and caching", async () => {
    const upload = await storage.presignPut("images/abc.png", { type: "image/png", bytes: 1234 });
    const url = new URL(upload.url);

    expect(url.origin).toBe("https://abc123.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/needcode-media/images/abc.png");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-Credential")).toBe(
      "AKIDEXAMPLE/20261128/auto/s3/aws4_request",
    );
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe(
      "cache-control;content-length;content-type;host",
    );
    expect(upload).toMatchObject({
      method: "PUT",
      headers: {
        "content-type": "image/png",
        "content-length": "1234",
        "cache-control": MEDIA_CACHE_CONTROL,
      },
      expiresAt: "2026-11-28T19:05:00.000Z",
    });
    // Never leak the secret.
    expect(upload.url).not.toContain(env.R2_SECRET_ACCESS_KEY);
  });

  it("produces the signature the SigV4 spec defines", async () => {
    const upload = await storage.presignPut("images/abc.png", { type: "image/png", bytes: 1234 });
    const url = new URL(upload.url);
    expect(url.searchParams.get("X-Amz-Signature")).toBe(
      expectedSignature(url, "PUT", upload.headers, env.R2_SECRET_ACCESS_KEY),
    );
  });

  it("gives a different signature for a different size or type", async () => {
    const sig = async (type: string, bytes: number) =>
      new URL((await storage.presignPut("images/abc.png", { type, bytes })).url).searchParams.get(
        "X-Amz-Signature",
      );
    const base = await sig("image/png", 1234);
    expect(await sig("image/png", 1235)).not.toBe(base);
    expect(await sig("image/gif", 1234)).not.toBe(base);
  });
});

describe("R2Storage object calls", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubFetch(response: Response) {
    const calls: Request[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push(new Request(input, init));
        return response.clone();
      }),
    );
    return calls;
  }
  const storage = new R2Storage(mediaConfig(env)!);

  it("HEADs with a signed request and reads size and type", async () => {
    const calls = stubFetch(
      new Response(null, { headers: { "content-length": "95", "content-type": "image/png" } }),
    );
    expect(await storage.head("images/a.png")).toEqual({ bytes: 95, type: "image/png" });
    expect(calls[0]!.method).toBe("HEAD");
    expect(calls[0]!.url).toBe(
      "https://abc123.r2.cloudflarestorage.com/needcode-media/images/a.png",
    );
    expect(calls[0]!.headers.get("authorization")).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\//,
    );
  });

  it("returns null for a missing object", async () => {
    stubFetch(new Response(null, { status: 404 }));
    expect(await storage.head("images/a.png")).toBeNull();
  });

  it("reads only the start of an object", async () => {
    const calls = stubFetch(new Response(new Uint8Array(10)));
    expect((await storage.readStart("images/a.png", 4)).length).toBe(4);
    expect(calls[0]!.headers.get("range")).toBe("bytes=0-3");
  });

  it("treats deleting a missing object as done, and fails on other errors", async () => {
    stubFetch(new Response(null, { status: 404 }));
    await expect(storage.delete("images/a.png")).resolves.toBeUndefined();
    stubFetch(new Response(null, { status: 500 }));
    await expect(storage.delete("images/a.png")).rejects.toThrow("500");
  });
});
