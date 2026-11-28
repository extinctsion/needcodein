import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OG_IMAGE, PRODUCTION_URL, siteUrl } from "./site";

const publicDir = join(__dirname, "..", "public");

/** Width and height from a PNG's IHDR chunk. */
function pngSize(path: string) {
  const buf = readFileSync(path);
  expect(buf.subarray(1, 4).toString("ascii")).toBe("PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe("siteUrl", () => {
  it("uses APP_URL first", () => {
    expect(siteUrl({ APP_URL: PRODUCTION_URL, URL: "https://other.example" }).href).toBe(
      "https://needcodein.netlify.app/",
    );
  });

  it("uses Netlify's main URL in production", () => {
    expect(
      siteUrl({
        CONTEXT: "production",
        URL: PRODUCTION_URL,
        DEPLOY_PRIME_URL: "https://main--needcodein.netlify.app",
      }).href,
    ).toBe("https://needcodein.netlify.app/");
  });

  it("uses the deploy URL on Netlify previews", () => {
    expect(
      siteUrl({
        CONTEXT: "deploy-preview",
        URL: PRODUCTION_URL,
        DEPLOY_PRIME_URL: "https://deploy-preview-55--needcodein.netlify.app",
      }).href,
    ).toBe("https://deploy-preview-55--needcodein.netlify.app/");
  });

  it("falls back to localhost when APP_URL is missing or invalid", () => {
    expect(siteUrl({}).href).toBe("http://localhost:3000/");
    expect(siteUrl({ APP_URL: "  " }).href).toBe("http://localhost:3000/");
    expect(siteUrl({ APP_URL: "not a url" }).href).toBe("http://localhost:3000/");
    expect(siteUrl({ APP_URL: "javascript:alert(1)" }).href).toBe("http://localhost:3000/");
  });
});

describe("brand assets in public/", () => {
  it.each([
    "favicon.svg",
    "favicon.ico",
    "favicon-32x32.png",
    "apple-touch-icon.png",
    "site.webmanifest",
    "logo-light.svg",
    "logo-dark.svg",
    "logo-mark.svg",
    "logo-mark-dark.svg",
    "wordmark-light.svg",
    "wordmark-dark.svg",
  ])("has %s", (file) => {
    expect(existsSync(join(publicDir, file))).toBe(true);
  });

  it("has an Open Graph image of the declared size", () => {
    expect(pngSize(join(publicDir, OG_IMAGE.url))).toEqual({
      width: OG_IMAGE.width,
      height: OG_IMAGE.height,
    });
  });

  it("has PNG icons matching their declared sizes", () => {
    expect(pngSize(join(publicDir, "favicon-32x32.png"))).toEqual({ width: 32, height: 32 });
    expect(pngSize(join(publicDir, "apple-touch-icon.png"))).toEqual({ width: 180, height: 180 });
  });

  it("lists manifest icons that exist with the stated sizes", () => {
    const manifest = JSON.parse(readFileSync(join(publicDir, "site.webmanifest"), "utf8")) as {
      name: string;
      icons: { src: string; sizes: string; type: string }[];
    };
    expect(manifest.name).toBe("needcode");
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons) {
      const [width, height] = icon.sizes.split("x").map(Number);
      expect(pngSize(join(publicDir, icon.src))).toEqual({ width, height });
    }
  });
});
