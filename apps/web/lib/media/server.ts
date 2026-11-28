import { getDb } from "@needcode/db";
import { mediaConfig, R2Storage } from "./storage";
import type { UploadDeps } from "./uploads";

/** Uploads wired to the real database and R2, or `null` when R2 isn't configured. */
export function uploadDeps(): UploadDeps | null {
  const config = mediaConfig();
  if (!config) return null;
  return { db: getDb(), storage: new R2Storage(config), config };
}

/** 503 for when uploads aren't configured (local development without R2). */
export function uploadsUnavailable(): Response {
  return Response.json(
    { error: "uploads_unavailable", message: "Image uploads aren't set up on this server." },
    { status: 503, headers: { "cache-control": "no-store" } },
  );
}
