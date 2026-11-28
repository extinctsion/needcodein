"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { Button } from "@/components/ui";
import { IMAGE_ACCEPT } from "@/lib/media/formats";
import { UploadError, uploadImage } from "@/lib/media/upload-client";

function ImageIcon() {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m21 16-5-5-8 8" />
    </svg>
  );
}

/**
 * Optional cover image: upload (to R2, see docs/media.md), change or remove. The server checks
 * on save that the URL is the writer's own confirmed upload.
 */
export function CoverImage({
  url,
  onChange,
  uploadsEnabled,
  serverError,
}: {
  url: string | null;
  onChange: (url: string | null) => void;
  uploadsEnabled: boolean;
  /** A problem the server found with the saved cover. */
  serverError?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function pick() {
    if (!uploadsEnabled) {
      setError("Image uploads aren't set up on this server.");
      return;
    }
    input.current?.click();
  }

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const image = await uploadImage(file);
      onChange(image.url);
    } catch (caught) {
      setError(
        caught instanceof UploadError ? caught.message : "The upload failed. Please try again.",
      );
    } finally {
      setUploading(false);
    }
  }

  const message = error ?? serverError;

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      {url ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="relative aspect-[1000/420] w-full overflow-hidden rounded-card bg-sunk sm:w-72">
            <Image
              src={url}
              alt="Cover image"
              fill
              sizes="(min-width: 640px) 288px, 100vw"
              className="object-cover"
            />
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={pick} disabled={uploading}>
              {uploading ? "Uploading…" : "Change"}
            </Button>
            <Button variant="ghost" onClick={() => onChange(null)} disabled={uploading}>
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={pick}
          disabled={uploading}
          className="flex h-11 cursor-pointer items-center gap-2 self-start rounded-control border border-dashed border-muted bg-transparent px-4 text-sm text-text hover:bg-sunk disabled:cursor-wait disabled:opacity-60"
        >
          <ImageIcon />
          {uploading ? "Uploading cover…" : "Add a cover image"}
        </button>
      )}
      {message ? (
        <p role="alert" className="m-0 text-[13px] font-medium text-accent-text">
          {message}
        </p>
      ) : null}
    </div>
  );
}
