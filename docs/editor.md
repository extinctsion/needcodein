# Article editor

The editor at `/write` (new article) and `/write/{id}` (an existing draft). PRD §5.4, issue #16, designs in [`design/`](design/README.md) (`editor-write`, `editor-preview`). Submitting for review, revisions and the "My articles" dashboard are in [`articles.md`](articles.md).

Code: [`apps/web/app/write/`](../apps/web/app/write/) (pages, client components, server actions) and [`apps/web/lib/articles/`](../apps/web/lib/articles/) (draft rules and storage, independent of HTTP).

## What the writer gets

- **Metadata:** optional cover image, title (up to 150 characters), optional topic (grouped by track), and up to 4 tags.
- **Markdown body** (up to 100,000 characters) with a toolbar: bold, italic, heading, link, code, image upload and Mermaid diagram. Paste or drop images into the body to upload them.
- **Write / Preview tabs.** Preview is rendered on the server by `renderMarkdown()` with `articleRenderOptions()` (`lib/articles/render.ts`) and shown with `<MarkdownBody>` under `<ArticleHeader>` (`components/article/`). **The article page (#18) must use the same three**, so a preview looks exactly like the published article.
- **Autosave** with a "saved 2 min ago" status, plus "Save draft" and Ctrl/⌘+S.
- A notice that published article text is licensed **CC BY-SA 4.0** (PRD §5.9).

`DRAFT` and `CHANGES_REQUESTED` articles open in the editor. A **published** article opens as an edit (an `ArticleRevision`): only its title and body can change, and the live version stays up until a reviewer approves the edit. Other statuses show the status and the latest reviewer note instead. **Submit for review** saves first, then sends exactly that version ([`articles.md`](articles.md#submitting-this-app)).

## Saving

```
type → 1.5 s quiet → saveDraftAction({ id, expectedUpdatedAt, fields })
```

- **Nothing is stored for an untouched editor.** The first save creates the draft, and the address changes to `/write/{id}` with `history.replaceState`, so a reload opens the draft.
- **One save at a time.** A change made during a save is saved right after it.
- **No silent overwrites.** Each save sends the `updatedAt` it last saw, and the update only applies if it still matches (compare-and-set in one `updateMany`). If another tab or device saved in between, the editor stops autosaving and asks the writer to reload, rather than overwriting either version.
- **Leaving the page:** the draft is saved as soon as the tab is hidden, and the browser warns before closing with unsaved changes.
- **Network errors** are retried after 2, 5, 10, then every 30 seconds. The text stays in the editor meanwhile.
- **New tags are proposed.** A tag that doesn't exist yet, once followed by a comma, is saved as a proposal (`Article.proposedTags`) and shown as a "New, needs approval" chip with a remove button. Up to 2 proposals, and 4 tags in all. Anything past that, or an invalid tag, is pointed out and left out of the save, so a typo never blocks saving the body. See [`articles.md`](articles.md#proposed-tags).

`saveDraft()` (`lib/articles/drafts.ts`) checks everything again on the server:

| Check | Why |
| --- | --- |
| Signed in, with a username (`requireOnboardedUser`) | Server actions can be called directly |
| Rate limit `draftSave`, 120 a minute per user | Autosave runs at most every 1.5 s ([`security.md`](security.md#rate-limiting)) |
| The article is the writer's own | Someone else's id gives the same answer as a missing one, so ids can't be probed |
| Status is `DRAFT` or `CHANGES_REQUESTED` | Submitted and published articles change through review |
| Title, body and tag lengths and formats (`validateDraft`) | |
| Tags and topic exist; at most 2 proposed tags and 4 in all | A proposal that already exists is saved as a normal tag |
| Rate limit `tagProposal`, 10 a day per user, only for saves that add a proposal | Each proposal lands in the admins' review queue |
| A cover is the writer's own **confirmed** upload (`findUsableMedia`) | [`media.md`](media.md#using-uploads) |

Saving writes the article and its tags in one transaction.

**Slugs:** while an article is a draft, its slug follows its title (`slugify`: lowercase ASCII, digits and hyphens, at most 80 characters, `untitled` if empty). If the author already has that slug, `-2`, `-3`... is added; if two saves race for it, the unique index catches it and a random suffix is used. Drafts have never been public, so changing their slug breaks no links.

## Preview

`previewAction(markdown)` renders on the server, because Shiki and the sanitizer run there. It is rate limited (`preview`, 60 a minute per user) and refuses bodies over the size limit. Preview is rendered when the tab is opened and cached until the body changes.

Images from anywhere other than `R2_PUBLIC_URL` become links in the preview and on the article page, because the Content Security Policy would block them anyway ([`markdown.md`](markdown.md)).

## Images

The cover button and the toolbar's image button use `uploadImage()` ([`media.md`](media.md)). While a body image uploads, a placeholder like `![Uploading diagram… (1)]()` holds its place, so the writer can keep typing; it is replaced by the image, or removed if the upload fails. Without R2 configured (local development), both buttons explain that uploads aren't set up.

## Keyboard

Everything is reachable with the keyboard:

| Keys | Does |
| --- | --- |
| Ctrl/⌘ + S | Save draft (anywhere on the page) |
| Ctrl/⌘ + B, I, K, E | Bold, italic, link, code (in the body) |
| ← → Home End | Move between toolbar buttons (one Tab stop, ARIA toolbar pattern) and between the Write and Preview tabs (ARIA tabs pattern) |
| Enter in the title | Save, instead of adding a newline |

Tab in the body moves focus on as usual, so keyboard users are never trapped in the textarea. Formatting goes through the browser's editing commands, so Ctrl/⌘+Z undoes it.

## Decisions and alternatives

- **Proposed tags, approved in review.** Writers can't create tags directly, so the tag list can't fill with typos or spam; they propose up to 2 and an admin approves them. Alternative: let anyone create a tag on save (simplest, but needs moderation).
- **A new tag needs its comma.** Autosave would otherwise propose every half-typed word ("r", "re", "red") and use up the rate limit. Alternative: commit the tag on blur, but focus moving to a suggestion button would commit it too early.
- **Server autosave only, no copy in the browser.** A save every 1.5 s, saving when the tab is hidden and a warning before closing cover most cases. A copy in `localStorage` would also survive a crash while offline; it could be added later with a "restore unsaved changes?" prompt.
- **Conflicts stop autosave** rather than merging. A merge (or showing both versions) would be friendlier, but two tabs on one draft is rare.
- **Server actions** for save and preview. Next.js runs a page's server actions one at a time, so a slow save can briefly delay a preview. If that becomes noticeable, preview can move to a route handler.
