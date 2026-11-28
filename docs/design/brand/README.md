# needcode brand assets

Put these files in `apps/web/public/` (and `apps/admin/public/` for the icons).

| File | Use |
| --- | --- |
| `logo-light.svg` / `logo-dark.svg` | Full logo for light / dark backgrounds |
| `wordmark-light.svg` / `wordmark-dark.svg` | Wordmark without the mark |
| `logo-mark.svg` / `logo-mark-dark.svg` | The square mark on its own |
| `favicon.svg`, `favicon.ico`, `favicon-32x32.png` | Browser tab icons |
| `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `site.webmanifest` | Home-screen and PWA icons |
| `og-image.png` | 1200x630 link preview for social sites |

## Next.js (App Router) — `app/layout.tsx`

```tsx
export const metadata = {
  title: { default: "needcode", template: "%s · needcode" },
  description: "System design and DSA, written by the community",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }, { url: "/favicon.ico", sizes: "any" }],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
  openGraph: { images: ["/og-image.png"] },
  twitter: { card: "summary_large_image", images: ["/og-image.png"] },
};
```

## Colors
- Clay `#B5532F` (light UI accent, mark tile) · Clay light `#D97757` (dark UI accent)
- Ivory `#FAF9F5` · Slate `#141413` · Charcoal `#262624`

Wordmark type: Source Serif 4 SemiBold (SIL Open Font License), converted to outlines.
