// Browser side of an image upload. Used by the editor (cover image, images in the body).
import { UPLOAD_PROBLEM_MESSAGES, checkUpload } from "./formats";

export type UploadedImage = {
  id: string;
  url: string;
  width: number | null;
  height: number | null;
};

/** A failed upload. `message` is written for the person uploading. */
export class UploadError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "UploadError";
  }
}

async function failure(response: Response, fallback: string): Promise<UploadError> {
  const body = (await response.json().catch(() => null)) as {
    error?: string;
    message?: string;
  } | null;
  return new UploadError(body?.message ?? fallback, body?.error ?? `http_${response.status}`);
}

/**
 * Uploads an image: reserve (server checks type and size), PUT straight to R2, then confirm
 * (server checks the stored file). Resolves with its public URL, or throws `UploadError`.
 * The same checks run on the server; checking here first just saves a round trip.
 */
export async function uploadImage(
  file: Blob,
  { signal, fetch: fetchImpl = fetch }: { signal?: AbortSignal; fetch?: typeof fetch } = {},
): Promise<UploadedImage> {
  const problem = checkUpload(file.type, file.size);
  if (problem) throw new UploadError(UPLOAD_PROBLEM_MESSAGES[problem], problem);

  const reserved = await fetchImpl("/api/uploads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: file.type, bytes: file.size }),
    signal,
  });
  if (!reserved.ok) throw await failure(reserved, "Couldn't start the upload. Please try again.");
  const { id, upload } = (await reserved.json()) as {
    id: string;
    upload: { url: string; method: "PUT"; headers: Record<string, string> };
  };

  // content-length is set by the browser from the body; it must match the signed size.
  const headers = Object.fromEntries(
    Object.entries(upload.headers).filter(([name]) => name.toLowerCase() !== "content-length"),
  );
  const put = await fetchImpl(upload.url, { method: upload.method, headers, body: file, signal });
  if (!put.ok)
    throw new UploadError("The upload failed. Please try again.", `storage_${put.status}`);

  const confirmed = await fetchImpl(`/api/uploads/${encodeURIComponent(id)}/complete`, {
    method: "POST",
    signal,
  });
  if (!confirmed.ok)
    throw await failure(confirmed, "Couldn't finish the upload. Please try again.");
  return (await confirmed.json()) as UploadedImage;
}
