// Which images we accept, and how to recognise them from their first bytes.
// Pure functions: shared by the upload routes, the browser helper and tests.

/** Largest upload, in bytes (PRD §5.4). */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/**
 * Largest image, in pixels. Bigger ones are refused even under 5 MB: a tiny, highly compressed
 * file can decode to gigabytes in the image optimizer ("decompression bomb").
 */
export const MAX_PIXELS = 50_000_000;
export const MAX_SIDE = 20_000;

/** Accepted types and the extension stored objects get. No SVG: it can carry script. */
export const IMAGE_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;

export type ImageType = keyof typeof IMAGE_TYPES;

export function isImageType(value: unknown): value is ImageType {
  return typeof value === "string" && Object.hasOwn(IMAGE_TYPES, value);
}

/** For the file picker's `accept` attribute. */
export const IMAGE_ACCEPT = Object.keys(IMAGE_TYPES).join(",");

export type UploadProblem = "type" | "size" | "empty";

/** Checks a declared type and size. Returns a problem, or `null` when acceptable. */
export function checkUpload(type: unknown, bytes: unknown): UploadProblem | null {
  if (!isImageType(type)) return "type";
  if (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes <= 0) return "empty";
  if (bytes > MAX_UPLOAD_BYTES) return "size";
  return null;
}

export const UPLOAD_PROBLEM_MESSAGES: Record<UploadProblem, string> = {
  type: "Only PNG, JPEG, WebP and GIF images can be uploaded.",
  size: "Images can be at most 5 MB.",
  empty: "That file is empty.",
};

/** How many leading bytes `sniffImage()` needs to find a JPEG's size past its metadata. */
export const SNIFF_BYTES = 128 * 1024;

export type SniffedImage = { type: ImageType; width: number | null; height: number | null };

const ascii = (bytes: Uint8Array, start: number, text: string) =>
  bytes.length >= start + text.length &&
  [...text].every((char, i) => bytes[start + i] === char.charCodeAt(0));

const u16be = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const u16le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u24le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
const u32be = (b: Uint8Array, i: number) =>
  ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;

function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i++; // fill byte
      continue;
    }
    // Start-of-frame markers carry the size. C4 (DHT), C8 (JPG) and CC (DAC) are not frames.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: u16be(b, i + 5), width: u16be(b, i + 7) };
    }
    if (marker === 0xd9 || marker === 0xda) return null; // end of image, or scan data
    i += 2 + u16be(b, i + 2);
  }
  return null;
}

/**
 * Identifies an image from its first bytes (at least 32; `SNIFF_BYTES` for JPEGs with large
 * metadata) and reads its size where the header has it. Returns `null` for anything that isn't a
 * PNG, JPEG, WebP or GIF, whatever its name or declared type.
 */
export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  if (bytes.length >= 24 && ascii(bytes, 0, "\x89PNG\r\n\x1a\n") && ascii(bytes, 12, "IHDR")) {
    return { type: "image/png", width: u32be(bytes, 16), height: u32be(bytes, 20) };
  }
  if (bytes.length >= 10 && (ascii(bytes, 0, "GIF87a") || ascii(bytes, 0, "GIF89a"))) {
    return { type: "image/gif", width: u16le(bytes, 6), height: u16le(bytes, 8) };
  }
  if (bytes.length >= 30 && ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP")) {
    if (ascii(bytes, 12, "VP8X")) {
      return { type: "image/webp", width: 1 + u24le(bytes, 24), height: 1 + u24le(bytes, 27) };
    }
    if (ascii(bytes, 12, "VP8L") && bytes[20] === 0x2f) {
      const b = bytes;
      return {
        type: "image/webp",
        width: 1 + (((b[22]! & 0x3f) << 8) | b[21]!),
        height: 1 + (((b[24]! & 0x0f) << 10) | (b[23]! << 2) | ((b[22]! & 0xc0) >> 6)),
      };
    }
    if (ascii(bytes, 12, "VP8 ")) {
      return {
        type: "image/webp",
        width: u16le(bytes, 26) & 0x3fff,
        height: u16le(bytes, 28) & 0x3fff,
      };
    }
    return null;
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const size = jpegSize(bytes);
    return { type: "image/jpeg", width: size?.width ?? null, height: size?.height ?? null };
  }
  return null;
}

/** Whether known dimensions are within `MAX_SIDE` and `MAX_PIXELS`. Unknown sizes pass. */
export function withinPixelLimits(image: Pick<SniffedImage, "width" | "height">): boolean {
  const { width, height } = image;
  if (width === null || height === null) return true;
  if (width < 1 || height < 1) return false;
  return width <= MAX_SIDE && height <= MAX_SIDE && width * height <= MAX_PIXELS;
}
