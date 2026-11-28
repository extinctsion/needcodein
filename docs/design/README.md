# needcode.in design

UI designs for the public site, exported from the design canvas. Use them as the visual reference when building pages.

- `screens/`: full-page PNGs of each screen.
- `html/`: static HTML for each screen, with the exact colors, spacing, type sizes and markup. Open one in a browser, or read it for exact values. It is a reference to translate into React and Tailwind components, not production code.
- `brand/`: logo, favicons, app icons, web manifest and link preview image. Copy into `apps/web/public/` (issue #5).

Admin screens live only in the private `needcodeadmin` repo.

## Screens

| Screen | Light | Dark | Mobile | Issues |
| --- | --- | --- | --- | --- |
| Home feed | [png](screens/home-light.png) · [html](html/home-light.html) | [png](screens/home-dark.png) · [html](html/home-dark.html) | [png](screens/home-mobile.png) · [html](html/home-mobile.html) | #21, #22 |
| Article | [png](screens/article-light.png) · [html](html/article-light.html) | [png](screens/article-dark.png) · [html](html/article-dark.html) | [png](screens/article-mobile-dark.png) (dark) · [html](html/article-mobile-dark.html) | #18, #23, #24 |
| Editor: write | [png](screens/editor-write.png) · [html](html/editor-write.html) | – | – | #16 |
| Editor: preview | [png](screens/editor-preview.png) · [html](html/editor-preview.html) | – | – | #16 |
| Profile with badges | [png](screens/profile.png) · [html](html/profile.html) | – | [png](screens/profile-mobile.png) · [html](html/profile-mobile.html) | #26 |
| Brand sheet | [png](screens/brand.png) · [html](html/brand.html) | – | – | #4, #5 |

Dark versions not drawn for a screen use the same layout with the dark tokens below.

### Home feed
![Home feed, light](screens/home-light.png)

### Article
![Article, light](screens/article-light.png)

### Editor
![Editor, write mode](screens/editor-write.png)

### Profile
![Profile with badges](screens/profile.png)

## Design tokens

| Token | Light | Dark |
| --- | --- | --- |
| `bg` (page) | `#FAF9F5` Ivory | `#262624` Charcoal |
| `surface` (cards, header) | `#FFFFFF` | `#30302E` |
| `sunk` (chips, code, wells) | `#F0EEE6` | `#1F1E1D` |
| `border` | `#E3DFD3` | `#46453F` |
| `text` | `#141413` Slate | `#F5F4EE` |
| `muted` (secondary text) | `#5E5D59` | `#B9B7AE` |
| `accent` (buttons, mark tile) | `#B5532F` Clay | `#D97757` Clay light |
| `on-accent` (text on accent) | `#FFFFFF` | `#141413` |
| `accent-text` (links, highlights) | `#A84E2C` | `#E8957A` |
| `accent-soft` (featured banner, pills) | `#F6E7DF` | `#4A3329` |
| `code` block background | `#1F1E1D` | `#1A1A19` |

All text pairs meet WCAG AA (4.5:1).

**Type**
- Headings, article body and logo: **Source Serif 4**, weight 600 for headings. Sizes: article title 46px (32px on mobile), section heading 28px, card title 23px, body 19px with line-height 1.7.
- Interface: **Inter**, 14–16px.
- Code: **JetBrains Mono**, 14px.

**Shape and spacing**
- Radius: cards 14–16px, buttons and inputs 10px, chips 999px (pill).
- Page container: `max-width: 1200px`, 24px side padding (16px on mobile).
- Two-column layouts are flex rows that wrap. The main column is `flex: 999 1 600px` and the sidebar `flex: 1 1 280px`, so the sidebar drops below on narrow screens.
- Touch targets: at least 44px tall.

**Header on mobile:** the wordmark is hidden and only the square mark shows, so the search, Write, notifications and avatar buttons fit at 390px.

**Icons:** simple 1.8px stroke line icons (heart, comment, bookmark, bell, search, share). Any consistent stroke icon set works, for example Lucide.
