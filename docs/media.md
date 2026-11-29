# Image uploads

Signed-in users upload images for covers and article bodies. Files go **straight from the browser to Cloudflare R2** through presigned URLs, so they never pass through our functions, and are served from `R2_PUBLIC_URL` (`media.needcode.in`). PRD §5.4. Code: [`apps/web/lib/media/`](../apps/web/lib/media/).

## Flow

```
browser                         needcode.in                         R2
   │ POST /api/uploads {type, bytes}  │                                │
   │────────────────────────────────▶│ check user, rate limit,        │
   │                                  │ type and size; MediaAsset      │
   │◀──── 201 {id, upload} ───────────│ (pending) + presigned PUT      │
   │ PUT upload.url (+ upload.headers)                                 │
   │──────────────────────────────────────────────────────────────────▶│ checks signature,
   │◀──────────────────────────────────────────────────────────── 200 │ type and size
   │ POST /api/uploads/{id}/complete  │                                │
   │────────────────────────────────▶│ HEAD + first 128 KB ──────────▶│
   │                                  │ size, type, magic bytes,       │
   │◀── 200 {id, url, width, height} ─│ pixel limits → confirm         │
```

In the browser, `uploadImage(file)` from `lib/media/upload-client.ts` does all three steps and throws `UploadError` with a message to show.

### `POST /api/uploads`

Body `{ "type": "image/png", "bytes": 123456 }`. Signed-in users with a username only, rate limited (`upload`: 30 an hour per user, [`security.md`](security.md#rate-limiting)), same-origin only.

| Status | Body |
| --- | --- |
| 201 | `{ id, upload: { url, method: "PUT", headers, expiresAt } }` |
| 400 | `{ error: "type" \| "size" \| "empty", message }` |
| 401 / 403 | signed out / no username yet |
| 429 | rate limited, with `Retry-After` |
| 503 | `uploads_unavailable`: R2 isn't configured (local development) |

The presigned URL is valid for 5 minutes. Its signature covers `content-type`, `content-length` and `cache-control`, so **R2 refuses a PUT of any other type or size**. The browser must send `upload.headers`; it sets `content-length` itself from the file.

### `POST /api/uploads/{id}/complete`

Checks what actually landed in R2, then confirms the asset. Only the uploader can complete an upload, and calling it twice is harmless.

| Status | Body |
| --- | --- |
| 200 | `{ id, url, width, height }`. `url` is on `R2_PUBLIC_URL`. |
| 404 | `not_found`: no such upload, or not yours |
| 409 | `not_uploaded`: nothing in R2 yet. Try again after the PUT. |
| 422 | `invalid`: the object and its row have been **deleted** |

## What is checked, and where

| Check | Reserve (server) | PUT (R2) | Complete (server) |
| --- | --- | --- | --- |
| Signed in, with a username | ✓ | | ✓ (owner only) |
| Type is PNG, JPEG, WebP or GIF | ✓ | ✓ signed | ✓ magic bytes must match |
| Size ≤ 5 MB | ✓ | ✓ signed, exact | ✓ |
| Really an image | | | ✓ magic bytes (`sniffImage`) |
| ≤ 20,000 px a side and ≤ 50 megapixels | | | ✓ (decompression bombs) |

SVG is never accepted, because it can carry script. Keys are random (`images/<128 random bits>.<ext>`), so URLs reveal nothing about the uploader and can't be guessed.

The checks in the browser (`uploadImage`) are only there to save a round trip. Everything is checked again on the server.

## Using uploads

- **Only confirmed assets may be used.** Before saving a cover image (or anything else that stores an upload's URL), call `findUsableMedia(deps, userId, url)`. It returns the asset only if it's confirmed and belongs to that user. The editor does this when saving a draft ([`editor.md`](editor.md)).
- Images in an article body are ordinary Markdown images. Pass `imageOrigins: [R2 public origin]` to `renderMarkdown()` so images from anywhere else become links ([`markdown.md`](markdown.md)).
- `next/image` can optimise uploads: `next.config.ts` allows `R2_PUBLIC_URL/images/**` in `images.remotePatterns`. On Netlify, Netlify Image CDN serves these. Check the first deploy preview with R2 configured to confirm the remote host is picked up.

## Clean-up

A reservation that is never completed (a closed tab, a failed PUT) leaves a pending `MediaAsset`, perhaps with an object. About 1 in 20 reserve requests also deletes pending uploads older than 24 hours, object first, then row, after the response is sent (`after()`). No cron job is needed.

Confirmed uploads that end up unused (an image removed from a draft) are kept for now. Sweeping those safely needs to know every place an image can be referenced, so it comes later.

## Setting up R2

R2 is only needed where people upload images: production (needcode.in). Deploy previews and local development can run without it; uploads then answer 503 and the editor says uploads aren't set up.

1. Create a bucket, e.g. `needcode-media`. If you later want uploads on previews too, give them a separate bucket.
2. Connect a custom domain (`media.needcode.in`) for public reads. Don't enable the `r2.dev` URL.
3. Create an **R2 API token** with *Object Read & Write* on that bucket only. Its access key ID and secret go into `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`.
4. Add a **CORS policy** to the bucket so browsers may PUT to it:

   ```json
   [
     {
       "AllowedOrigins": ["https://needcode.in", "https://www.needcode.in", "https://needcode.netlify.app"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["content-type", "cache-control"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   Deploy previews have their own origins (`https://deploy-preview-N--needcode.netlify.app`). Either list the ones you test, or give the preview bucket a broader policy. Never broaden the production one.
5. Set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` and `R2_PUBLIC_URL` on Netlify ([`deployment.md`](deployment.md#3-netlify-environment-variables)). `R2_ACCOUNT_ID` and `R2_PUBLIC_URL` are also read **at build time** for the CSP and `next/image`.

`R2_ENDPOINT` optionally points at another S3-compatible store (for example one running locally). It replaces the R2 endpoint for both signing and the CSP's `connect-src`. Without any R2 settings, the upload routes answer 503 and the rest of the site works normally.
