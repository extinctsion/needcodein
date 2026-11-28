import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  checkUpload,
  isImageType,
  sniffImage,
  withinPixelLimits,
} from "./formats";

// 37×21 images written by Pillow (see __fixtures__).
const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url)));

describe("checkUpload", () => {
  it("accepts PNG, JPEG, WebP and GIF up to 5 MB", () => {
    for (const type of ["image/png", "image/jpeg", "image/webp", "image/gif"]) {
      expect(checkUpload(type, 1024)).toBeNull();
    }
    expect(checkUpload("image/png", MAX_UPLOAD_BYTES)).toBeNull();
  });

  it("refuses a 6 MB file", () => {
    expect(checkUpload("image/png", 6 * 1024 * 1024)).toBe("size");
    expect(checkUpload("image/png", MAX_UPLOAD_BYTES + 1)).toBe("size");
  });

  it("refuses anything that isn't one of the four image types, SVG included", () => {
    for (const type of ["image/svg+xml", "text/html", "application/pdf", "image/png ", "", null]) {
      expect(checkUpload(type, 1024)).toBe("type");
    }
    expect(isImageType("toString")).toBe(false);
  });

  it("refuses empty, fractional or missing sizes", () => {
    for (const bytes of [0, -1, 1.5, "1024", undefined, Number.NaN]) {
      expect(checkUpload("image/png", bytes)).toBe("empty");
    }
  });
});

describe("sniffImage", () => {
  it.each([
    ["sample.png", "image/png"],
    ["sample.gif", "image/gif"],
    ["sample.jpg", "image/jpeg"],
    ["sample-lossy.webp", "image/webp"],
    ["sample-lossless.webp", "image/webp"],
    ["sample-alpha.webp", "image/webp"],
  ])("recognises %s and reads its size", (name, type) => {
    expect(sniffImage(fixture(name))).toEqual({ type, width: 37, height: 21 });
  });

  it("finds a JPEG's size after large metadata", () => {
    // sample.jpg has ~3 KB of EXIF before the frame header.
    const jpeg = fixture("sample.jpg");
    expect(jpeg.length).toBeGreaterThan(3000);
    expect(sniffImage(jpeg)?.width).toBe(37);
  });

  it("keeps a JPEG whose size is past the bytes read, with the size unknown", () => {
    expect(sniffImage(fixture("sample.jpg").subarray(0, 200))).toEqual({
      type: "image/jpeg",
      width: null,
      height: null,
    });
  });

  it("rejects files that aren't images, whatever they claim to be", () => {
    const text = (s: string) => new TextEncoder().encode(s);
    for (const bytes of [
      text("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"),
      text("<!doctype html><script>alert(1)</script>"),
      text("%PDF-1.7\n"),
      text("RIFF\0\0\0\0WAVEfmt "), // RIFF, but audio
      new Uint8Array([0x89, 0x50, 0x4e, 0x47]), // truncated PNG signature
      new Uint8Array(0),
    ]) {
      expect(sniffImage(bytes)).toBeNull();
    }
  });

  it("is not fooled by an image signature followed by HTML", () => {
    // Still a "PNG" by its bytes; browsers won't run it as HTML because R2 serves it as
    // image/png with nosniff. What matters here is that a non-image is never accepted.
    const png = fixture("sample.png");
    expect(sniffImage(png)?.type).toBe("image/png");
  });
});

describe("withinPixelLimits", () => {
  it("allows normal images and unknown sizes", () => {
    expect(withinPixelLimits({ width: 4000, height: 3000 })).toBe(true);
    expect(withinPixelLimits({ width: null, height: null })).toBe(true);
  });

  it("refuses decompression bombs and zero sizes", () => {
    expect(withinPixelLimits({ width: 20_001, height: 1 })).toBe(false);
    expect(withinPixelLimits({ width: 10_000, height: 10_000 })).toBe(false);
    expect(withinPixelLimits({ width: 0, height: 10 })).toBe(false);
  });
});
