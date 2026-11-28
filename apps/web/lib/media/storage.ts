import { AwsClient } from "aws4fetch";

// Cloudflare R2 through its S3-compatible API, signed with SigV4 (aws4fetch).
// Server-only: it holds the R2 secret. See docs/media.md.

type Env = Record<string, string | undefined>;

export type MediaConfig = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Where objects are served from, e.g. https://media.needcode.in (no trailing slash). */
  publicUrl: string;
  /** The S3 API origin: https://<account>.r2.cloudflarestorage.com, or R2_ENDPOINT. */
  endpoint: string;
};

/** R2 settings from the environment, or `null` when uploads aren't set up (e.g. local dev). */
export function mediaConfig(env: Env = process.env): MediaConfig | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = env.R2_BUCKET?.trim();
  const publicUrl = env.R2_PUBLIC_URL?.trim().replace(/\/+$/, "");
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) return null;
  if (!/^[a-z0-9]+$/i.test(accountId) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
    return null;
  }
  const endpoint = (
    env.R2_ENDPOINT?.trim() || `https://${accountId}.r2.cloudflarestorage.com`
  ).replace(/\/+$/, "");
  return { accountId, accessKeyId, secretAccessKey, bucket, publicUrl, endpoint };
}

/** Public URL of a stored object. */
export function publicMediaUrl(config: Pick<MediaConfig, "publicUrl">, key: string): string {
  return `${config.publicUrl}/${key}`;
}

/** Objects are never changed after upload (new image, new key), so caches may keep them. */
export const MEDIA_CACHE_CONTROL = "public, max-age=31536000, immutable";

/** How long a presigned upload URL works. */
export const UPLOAD_URL_TTL_SECONDS = 5 * 60;

export type PresignedUpload = {
  url: string;
  method: "PUT";
  /** Send exactly these with the PUT: they are part of the signature. */
  headers: Record<string, string>;
  expiresAt: string;
};

export type ObjectHead = { bytes: number; type: string | null };

/** What the upload flow needs from storage. A fake implements it in tests. */
export interface MediaStorage {
  presignPut(key: string, input: { type: string; bytes: number }): Promise<PresignedUpload>;
  /** Size and type of a stored object, or `null` if it doesn't exist. */
  head(key: string): Promise<ObjectHead | null>;
  /** The object's first `length` bytes (fewer if it is shorter). */
  readStart(key: string, length: number): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
}

/** SigV4 date format: 20261128T190000Z. */
function amzDate(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** R2 through its S3 API. Path-style URLs, matching `connect-src` in the CSP (docs/security.md). */
export class R2Storage implements MediaStorage {
  private readonly client: AwsClient;

  constructor(
    private readonly config: MediaConfig,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.client = new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      service: "s3",
      region: "auto",
      // aws4fetch retries 5xx up to 10 times with backoff by default; keep requests short.
      retries: 2,
    });
  }

  private objectUrl(key: string): string {
    const path = key.split("/").map(encodeURIComponent).join("/");
    return `${this.config.endpoint}/${this.config.bucket}/${path}`;
  }

  async presignPut(key: string, input: { type: string; bytes: number }): Promise<PresignedUpload> {
    const now = this.now();
    const headers = {
      "content-type": input.type,
      "content-length": String(input.bytes),
      "cache-control": MEDIA_CACHE_CONTROL,
    };
    const url = new URL(this.objectUrl(key));
    url.searchParams.set("X-Amz-Expires", String(UPLOAD_URL_TTL_SECONDS));
    // allHeaders: sign content-type and content-length too, so R2 refuses any other type or size.
    const signed = await this.client.sign(url.toString(), {
      method: "PUT",
      headers,
      aws: { signQuery: true, allHeaders: true, datetime: amzDate(now) },
    });
    return {
      url: signed.url,
      method: "PUT",
      headers,
      expiresAt: new Date(now.getTime() + UPLOAD_URL_TTL_SECONDS * 1000).toISOString(),
    };
  }

  async head(key: string): Promise<ObjectHead | null> {
    const response = await this.client.fetch(this.objectUrl(key), { method: "HEAD" });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`R2 HEAD failed: ${response.status}`);
    return {
      bytes: Number(response.headers.get("content-length") ?? NaN),
      type: response.headers.get("content-type"),
    };
  }

  async readStart(key: string, length: number): Promise<Uint8Array> {
    const response = await this.client.fetch(this.objectUrl(key), {
      headers: { range: `bytes=0-${length - 1}` },
    });
    if (!response.ok) throw new Error(`R2 GET failed: ${response.status}`);
    // Ranges are honoured by R2; slice anyway in case a server ignores them.
    return new Uint8Array(await response.arrayBuffer()).subarray(0, length);
  }

  async delete(key: string): Promise<void> {
    const response = await this.client.fetch(this.objectUrl(key), { method: "DELETE" });
    if (!response.ok && response.status !== 404) {
      throw new Error(`R2 DELETE failed: ${response.status}`);
    }
  }
}
