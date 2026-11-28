import { readFileSync } from "node:fs";
import type { PrismaClient } from "@needcode/db";
import { beforeEach, describe, expect, it } from "vitest";
import { mediaConfig, type MediaStorage } from "./storage";
import {
  PENDING_UPLOAD_TTL_MS,
  cleanupStaleUploads,
  completeUpload,
  createUpload,
  findUsableMedia,
  type UploadDeps,
} from "./uploads";

const png = new Uint8Array(readFileSync(new URL("./__fixtures__/sample.png", import.meta.url)));

type Row = {
  id: string;
  ownerId: string;
  r2Key: string;
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  createdAt: Date;
  confirmedAt: Date | null;
};

/** Just enough of Prisma's `mediaAsset` for the upload flow. */
function fakeDb() {
  const rows = new Map<string, Row>();
  let next = 1;
  const pick = (row: Row, select?: Record<string, boolean>) =>
    select
      ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k as keyof Row]]))
      : { ...row };
  const mediaAsset = {
    create: async ({
      data,
      select,
    }: {
      data: Omit<Row, "id" | "width" | "height" | "createdAt" | "confirmedAt">;
      select?: Record<string, boolean>;
    }) => {
      const row: Row = {
        id: `m${next++}`,
        width: null,
        height: null,
        createdAt: new Date(),
        confirmedAt: null,
        ...data,
      };
      rows.set(row.id, row);
      return pick(row, select);
    },
    findUnique: async ({ where }: { where: { id?: string; r2Key?: string } }) =>
      [...rows.values()].find((r) => (where.id ? r.id === where.id : r.r2Key === where.r2Key)) ??
      null,
    update: async ({
      where,
      data,
      select,
    }: {
      where: { id: string };
      data: Partial<Row>;
      select?: Record<string, boolean>;
    }) => {
      const row = rows.get(where.id)!;
      Object.assign(row, data);
      return pick(row, select);
    },
    deleteMany: async ({ where }: { where: { id: string } }) => ({
      count: rows.delete(where.id) ? 1 : 0,
    }),
    findMany: async ({ where, take }: { where: { createdAt: { lt: Date } }; take: number }) =>
      [...rows.values()]
        .filter((r) => r.confirmedAt === null && r.createdAt < where.createdAt.lt)
        .slice(0, take),
  };
  return { rows, db: { mediaAsset } as unknown as PrismaClient };
}

/** A bucket: `put` stands in for the browser's PUT to the presigned URL. */
function fakeStorage() {
  const objects = new Map<string, { body: Uint8Array; type: string }>();
  const deleted: string[] = [];
  const storage: MediaStorage = {
    presignPut: async (key, { type, bytes }) => ({
      url: `https://r2.example/${key}?sig`,
      method: "PUT",
      headers: { "content-type": type, "content-length": String(bytes) },
      expiresAt: new Date().toISOString(),
    }),
    head: async (key) => {
      const o = objects.get(key);
      return o ? { bytes: o.body.length, type: o.type } : null;
    },
    readStart: async (key, length) => objects.get(key)!.body.subarray(0, length),
    delete: async (key) => {
      objects.delete(key);
      deleted.push(key);
    },
  };
  const put = (key: string, body: Uint8Array, type: string) => objects.set(key, { body, type });
  return { storage, objects, deleted, put };
}

const config = mediaConfig({
  R2_ACCOUNT_ID: "abc",
  R2_ACCESS_KEY_ID: "id",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET: "media",
  R2_PUBLIC_URL: "https://media.needcode.in",
})!;

let db: ReturnType<typeof fakeDb>;
let bucket: ReturnType<typeof fakeStorage>;
let deps: UploadDeps;

beforeEach(() => {
  db = fakeDb();
  bucket = fakeStorage();
  deps = { db: db.db, storage: bucket.storage, config };
});

async function reserve(type = "image/png", bytes = png.length, owner = "u1") {
  const result = await createUpload(deps, owner, { type, bytes });
  if (!result.ok) throw new Error(result.message);
  return { id: result.id, key: db.rows.get(result.id)!.r2Key, upload: result.upload };
}

describe("createUpload", () => {
  it("refuses a 6 MB file and non-images before anything is stored", async () => {
    expect(await createUpload(deps, "u1", { type: "image/png", bytes: 6 * 1024 * 1024 })).toEqual({
      ok: false,
      problem: "size",
      message: "Images can be at most 5 MB.",
    });
    expect(await createUpload(deps, "u1", { type: "text/html", bytes: 100 })).toMatchObject({
      ok: false,
      problem: "type",
    });
    expect(await createUpload(deps, "u1", { type: "image/svg+xml", bytes: 100 })).toMatchObject({
      problem: "type",
    });
    expect(db.rows.size).toBe(0);
  });

  it("records a pending asset under a random key and returns a presigned PUT", async () => {
    const { id, key, upload } = await reserve();
    expect(key).toMatch(/^images\/[\w-]{22}\.png$/);
    expect(key).not.toContain("u1");
    expect(db.rows.get(id)).toMatchObject({
      ownerId: "u1",
      mime: "image/png",
      bytes: 95,
      confirmedAt: null,
    });
    expect(upload.headers).toMatchObject({ "content-type": "image/png", "content-length": "95" });
    expect((await reserve()).key).not.toBe(key);
  });
});

describe("completeUpload", () => {
  it("confirms a real image and returns its public URL and size", async () => {
    const { id, key } = await reserve();
    bucket.put(key, png, "image/png");
    expect(await completeUpload(deps, "u1", id)).toEqual({
      ok: true,
      id,
      url: `https://media.needcode.in/${key}`,
      width: 37,
      height: 21,
    });
    expect(db.rows.get(id)!.confirmedAt).toBeInstanceOf(Date);
  });

  it("is idempotent", async () => {
    const { id, key } = await reserve();
    bucket.put(key, png, "image/png");
    const first = await completeUpload(deps, "u1", id);
    expect(await completeUpload(deps, "u1", id)).toEqual(first);
  });

  it("says when nothing has been uploaded yet, and keeps the reservation", async () => {
    const { id } = await reserve();
    expect(await completeUpload(deps, "u1", id)).toMatchObject({
      ok: false,
      problem: "not_uploaded",
    });
    expect(db.rows.has(id)).toBe(true);
  });

  it("deletes a non-image sent with an image type", async () => {
    const html = new TextEncoder().encode("<!doctype html><script>alert(1)</script>".padEnd(95));
    const { id, key } = await reserve("image/png", html.length);
    bucket.put(key, html, "image/png");
    expect(await completeUpload(deps, "u1", id)).toMatchObject({ ok: false, problem: "invalid" });
    expect(bucket.objects.has(key)).toBe(false);
    expect(db.rows.has(id)).toBe(false);
  });

  it("deletes an object whose size or type differs from what was approved", async () => {
    const bigger = await reserve("image/png", 50);
    bucket.put(bigger.key, png, "image/png"); // 95 bytes, 50 approved
    expect(await completeUpload(deps, "u1", bigger.id)).toMatchObject({ problem: "invalid" });

    const otherType = await reserve("image/gif");
    bucket.put(otherType.key, png, "image/gif"); // a PNG declared as GIF
    expect(await completeUpload(deps, "u1", otherType.id)).toMatchObject({ problem: "invalid" });
    expect(bucket.deleted).toEqual([bigger.key, otherType.key]);
  });

  it("refuses decompression bombs", async () => {
    // A PNG header claiming 30,000 × 30,000 pixels.
    const bomb = png.slice();
    new DataView(bomb.buffer).setUint32(16, 30_000);
    new DataView(bomb.buffer).setUint32(20, 30_000);
    const { id, key } = await reserve();
    bucket.put(key, bomb, "image/png");
    expect(await completeUpload(deps, "u1", id)).toMatchObject({ problem: "invalid" });
  });

  it("treats someone else's upload as not found, and leaves it alone", async () => {
    const { id, key } = await reserve();
    bucket.put(key, png, "image/png");
    expect(await completeUpload(deps, "intruder", id)).toMatchObject({
      ok: false,
      problem: "not_found",
    });
    expect(await completeUpload(deps, "u1", "missing")).toMatchObject({ problem: "not_found" });
    expect(db.rows.get(id)!.confirmedAt).toBeNull();
  });
});

describe("findUsableMedia", () => {
  it("returns only the owner's confirmed uploads, by URL", async () => {
    const { id, key } = await reserve();
    const url = `https://media.needcode.in/${key}`;
    expect(await findUsableMedia(deps, "u1", url)).toBeNull(); // still pending

    bucket.put(key, png, "image/png");
    await completeUpload(deps, "u1", id);
    expect(await findUsableMedia(deps, "u1", url)).toMatchObject({ id });
    expect(await findUsableMedia(deps, "u2", url)).toBeNull();
    expect(await findUsableMedia(deps, "u1", `https://evil.example/${key}`)).toBeNull();
  });
});

describe("cleanupStaleUploads", () => {
  it("removes pending uploads older than a day, object and row", async () => {
    const stale = await reserve();
    bucket.put(stale.key, png, "image/png");
    const fresh = await reserve();
    const done = await reserve();
    bucket.put(done.key, png, "image/png");
    await completeUpload(deps, "u1", done.id);
    for (const { id } of [stale, done])
      db.rows.get(id)!.createdAt = new Date(Date.now() - PENDING_UPLOAD_TTL_MS - 1000);

    expect(await cleanupStaleUploads(deps)).toBe(1);
    expect(bucket.deleted).toEqual([stale.key]);
    expect([...db.rows.keys()].sort()).toEqual([fresh.id, done.id].sort());
  });
});
