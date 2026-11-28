import { describe, expect, it, vi } from "vitest";
import { UploadError, uploadImage } from "./upload-client";

const image = (type = "image/png", size = 95) => new Blob([new Uint8Array(size)], { type });

function fakeFetch(responses: Response[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    return responses.shift()!;
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

describe("uploadImage", () => {
  it("reserves, PUTs to storage with the signed headers, then confirms", async () => {
    const { fetch, calls } = fakeFetch([
      json(
        {
          id: "m1",
          upload: {
            url: "https://r2.example/b/images/x.png?X-Amz-Signature=s",
            method: "PUT",
            headers: {
              "content-type": "image/png",
              "content-length": "95",
              "cache-control": "public",
            },
          },
        },
        201,
      ),
      new Response(null, { status: 200 }),
      json({ id: "m1", url: "https://media.needcode.in/images/x.png", width: 37, height: 21 }),
    ]);

    const file = image();
    expect(await uploadImage(file, { fetch })).toEqual({
      id: "m1",
      url: "https://media.needcode.in/images/x.png",
      width: 37,
      height: 21,
    });
    expect(calls.map((c) => [c.init.method, c.url])).toEqual([
      ["POST", "/api/uploads"],
      ["PUT", "https://r2.example/b/images/x.png?X-Amz-Signature=s"],
      ["POST", "/api/uploads/m1/complete"],
    ]);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ type: "image/png", bytes: 95 });
    // content-length is set by the browser from the body.
    expect(calls[1]!.init.headers).toEqual({
      "content-type": "image/png",
      "cache-control": "public",
    });
    expect(calls[1]!.init.body).toBe(file);
  });

  it("refuses too-large files and non-images before any request", async () => {
    const { fetch, calls } = fakeFetch([]);
    await expect(uploadImage(image("image/png", 6 * 1024 * 1024), { fetch })).rejects.toMatchObject(
      {
        code: "size",
      },
    );
    await expect(uploadImage(image("image/svg+xml"), { fetch })).rejects.toBeInstanceOf(
      UploadError,
    );
    expect(calls).toEqual([]);
  });

  it("passes on the server's message", async () => {
    const { fetch } = fakeFetch([
      json({ error: "rate_limited", message: "Too many requests." }, 429),
    ]);
    await expect(uploadImage(image(), { fetch })).rejects.toMatchObject({
      code: "rate_limited",
      message: "Too many requests.",
    });
  });

  it("reports a failed PUT without confirming", async () => {
    const { fetch, calls } = fakeFetch([
      json({ id: "m1", upload: { url: "https://r2.example/x", method: "PUT", headers: {} } }, 201),
      new Response(null, { status: 403 }),
    ]);
    await expect(uploadImage(image(), { fetch })).rejects.toMatchObject({ code: "storage_403" });
    expect(calls).toHaveLength(2);
  });
});
