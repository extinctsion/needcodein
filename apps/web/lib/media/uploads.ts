import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@needcode/db";
import {
  IMAGE_TYPES,
  MAX_UPLOAD_BYTES,
  SNIFF_BYTES,
  UPLOAD_PROBLEM_MESSAGES,
  checkUpload,
  sniffImage,
  withinPixelLimits,
  type ImageType,
  type UploadProblem,
} from "./formats";
import {
  publicMediaUrl,
  type MediaConfig,
  type MediaStorage,
  type PresignedUpload,
} from "./storage";

// The upload flow, independent of HTTP (routes in app/api/uploads). See docs/media.md.
//
// 1. `createUpload`: checks type and size, records a pending MediaAsset under a random key and
//    returns a presigned PUT whose signature fixes the type and exact size.
// 2. The browser PUTs the file straight to R2.
// 3. `completeUpload`: checks the stored object (size, type, magic bytes, pixel limits), then
//    confirms the asset. Anything wrong deletes the object and the row.
// Only confirmed assets may be used in articles (`findUsableMedia`).

/** Pending uploads older than this are abandoned and cleaned up. */
export const PENDING_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

export type UploadDeps = { db: PrismaClient; storage: MediaStorage; config: MediaConfig };

export type CreateUploadResult =
  | { ok: true; id: string; upload: PresignedUpload }
  | { ok: false; problem: UploadProblem; message: string };

/** Objects live at `images/<random>.<ext>`: unguessable, and nothing about the uploader. */
export function newMediaKey(type: ImageType): string {
  return `images/${randomBytes(16).toString("base64url")}.${IMAGE_TYPES[type]}`;
}

export async function createUpload(
  { db, storage }: UploadDeps,
  ownerId: string,
  input: { type: unknown; bytes: unknown },
): Promise<CreateUploadResult> {
  const problem = checkUpload(input.type, input.bytes);
  if (problem) return { ok: false, problem, message: UPLOAD_PROBLEM_MESSAGES[problem] };
  const type = input.type as ImageType;
  const bytes = input.bytes as number;

  const key = newMediaKey(type);
  const asset = await db.mediaAsset.create({
    data: { ownerId, r2Key: key, mime: type, bytes },
    select: { id: true },
  });
  const upload = await storage.presignPut(key, { type, bytes });
  return { ok: true, id: asset.id, upload };
}

export type CompleteProblem = "not_found" | "not_uploaded" | "invalid";

export type CompleteUploadResult =
  | { ok: true; id: string; url: string; width: number | null; height: number | null }
  | { ok: false; problem: CompleteProblem; message: string };

const COMPLETE_MESSAGES: Record<CompleteProblem, string> = {
  not_found: "Upload not found.",
  not_uploaded: "The file hasn't finished uploading. Please try again.",
  invalid: "That file isn't a valid PNG, JPEG, WebP or GIF image under 5 MB.",
};

const completeFailure = (problem: CompleteProblem): CompleteUploadResult => ({
  ok: false,
  problem,
  message: COMPLETE_MESSAGES[problem],
});

/**
 * Confirms an upload after checking what actually landed in storage. Only the uploader can
 * confirm. Calling it again on a confirmed asset returns the same result.
 */
export async function completeUpload(
  { db, storage, config }: UploadDeps,
  ownerId: string,
  id: string,
): Promise<CompleteUploadResult> {
  const asset = await db.mediaAsset.findUnique({ where: { id } });
  // Someone else's asset looks the same as a missing one.
  if (!asset || asset.ownerId !== ownerId) return completeFailure("not_found");
  const url = publicMediaUrl(config, asset.r2Key);
  if (asset.confirmedAt) {
    return { ok: true, id: asset.id, url, width: asset.width, height: asset.height };
  }

  const head = await storage.head(asset.r2Key);
  if (!head) return completeFailure("not_uploaded");

  const sniffed =
    head.bytes === asset.bytes && head.bytes <= MAX_UPLOAD_BYTES && head.type === asset.mime
      ? sniffImage(await storage.readStart(asset.r2Key, SNIFF_BYTES))
      : null;
  if (!sniffed || sniffed.type !== asset.mime || !withinPixelLimits(sniffed)) {
    await storage.delete(asset.r2Key);
    await db.mediaAsset.deleteMany({ where: { id: asset.id } });
    return completeFailure("invalid");
  }

  const confirmed = await db.mediaAsset.update({
    where: { id: asset.id },
    data: { confirmedAt: new Date(), width: sniffed.width, height: sniffed.height },
    select: { id: true, width: true, height: true },
  });
  return { ok: true, url, ...confirmed };
}

/**
 * The confirmed asset behind a media URL, if it belongs to `ownerId`. Use it before saving a cover
 * image or anything else that points at an upload, so drafts can only use finished uploads.
 */
export async function findUsableMedia(
  { db, config }: { db: PrismaClient; config: Pick<MediaConfig, "publicUrl"> },
  ownerId: string,
  url: string,
) {
  const prefix = `${config.publicUrl}/`;
  if (!url.startsWith(prefix)) return null;
  const asset = await db.mediaAsset.findUnique({ where: { r2Key: url.slice(prefix.length) } });
  if (!asset || asset.ownerId !== ownerId || !asset.confirmedAt) return null;
  return asset;
}

/**
 * Deletes uploads that were never confirmed within `PENDING_UPLOAD_TTL_MS`, object first, then
 * row. At most `limit` per call. Returns how many were removed.
 */
export async function cleanupStaleUploads(
  { db, storage }: Pick<UploadDeps, "db" | "storage">,
  { now = new Date(), limit = 50 }: { now?: Date; limit?: number } = {},
): Promise<number> {
  const stale = await db.mediaAsset.findMany({
    where: {
      confirmedAt: null,
      createdAt: { lt: new Date(now.getTime() - PENDING_UPLOAD_TTL_MS) },
    },
    select: { id: true, r2Key: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let removed = 0;
  for (const asset of stale) {
    await storage.delete(asset.r2Key);
    await db.mediaAsset.deleteMany({ where: { id: asset.id } });
    removed++;
  }
  return removed;
}
