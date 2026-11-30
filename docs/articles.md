# Article lifecycle and review

How an article moves from draft to published, and how edits to published articles are reviewed. PRD §4 and §5.4, issue #17. Writing and autosave are in [`editor.md`](editor.md); the admin side is in the private `needcodeadmin` repo (its issue #10).

## Statuses

```
DRAFT ──submit──▶ SUBMITTED ──open──▶ IN_REVIEW ──▶ PUBLISHED | CHANGES_REQUESTED | REJECTED
IN_REVIEW ──schedule──▶ SCHEDULED ──at scheduledFor, or "publish now"──▶ PUBLISHED
SCHEDULED ──unschedule──▶ IN_REVIEW
CHANGES_REQUESTED ──resubmit──▶ SUBMITTED
PUBLISHED ──archive──▶ ARCHIVED ──restore──▶ PUBLISHED
DRAFT ──publish directly──▶ PUBLISHED            (admins only, e.g. team articles)
```

`REJECTED` is final for that article. The author can start a new one.

### Who may do what

The rules live in **`@needcode/db`** (`packages/db/src/article-status.ts`), so this app and the admin app enforce exactly the same ones:

```ts
import { canTransitionArticle, canTransitionRevision } from "@needcode/db";

const check = canTransitionArticle(article.status, "PUBLISHED", {
  actor: { id: user.id, role: user.role },
  authorId: article.authorId,
});
if (!check.ok) throw new Error(check.reason); // "not_allowed" | "forbidden" | "own_article"
```

| Transition | Who |
| --- | --- |
| `DRAFT` / `CHANGES_REQUESTED` → `SUBMITTED` | the author |
| `SUBMITTED` → `IN_REVIEW` → `PUBLISHED` / `CHANGES_REQUESTED` / `REJECTED` | a reviewer or admin, **never on their own article** |
| `IN_REVIEW` → `SCHEDULED` → `PUBLISHED`, `SCHEDULED` → `IN_REVIEW` | a reviewer or admin, never on their own article |
| `PUBLISHED` ⇄ `ARCHIVED`, `DRAFT` → `PUBLISHED` | an admin |

Anything not in the table is refused (`not_allowed`). `src/article-status.test.ts` covers every rule.

Checking the rule isn't enough on its own: the update must also be **conditional on the status it was checked against** (`updateMany({ where: { id, status: from, ... } })`), so two people acting at once can't both succeed.

### Scheduled publishing (admin app)

A reviewer can approve an article to go live later instead of now (admin issue #26):

- Scheduling sets `status = SCHEDULED` and `scheduledFor`, and renders `bodyHtml` / `readingMinutes` then, like publishing does. The author can't edit a scheduled article.
- A scheduled job in the admin app publishes due articles: `updateMany({ where: { status: "SCHEDULED", scheduledFor: { lte: now } } })`, one at a time and conditional on the status, then sets `publishedAt` and clears `scheduledFor`, and revalidates like any publish. It has no actor: the reviewer's transition check ran when scheduling.
- Unscheduling (`SCHEDULED` → `IN_REVIEW`) clears `scheduledFor`.
- The public site only ever reads `PUBLISHED` articles, so a scheduled one stays hidden until the job runs. Its author sees it under **Scheduled** on My articles with the publish time. Deleting the account withdraws it like any other unpublished article.

## Submitting (this app)

`submitForReview()` in `apps/web/lib/articles/review-flow.ts`, called by `submitAction` in `app/write/actions.ts`:

1. The editor saves everything first, then submits the **version it just saved** (`expectedUpdatedAt`). If the article changed since (another tab), nothing is submitted.
2. The server checks the transition rule, then the **saved** text: a title of at least 5 characters and a body of at least 200 (`submissionProblem()`), whatever the browser says.
3. `DRAFT` or `CHANGES_REQUESTED` → `SUBMITTED`, with `submittedAt` set, in one conditional update.
4. The author lands on **My articles** with a confirmation.

Submitted and in-review articles can't be edited until a reviewer asks for changes. Rate limit: `submit`, 20 an hour per user.

## Proposed tags

Authors can ask for a tag the site doesn't have yet. New tags are **proposed** while writing and **approved during review**:

- The editor saves them in `Article.proposedTags` (see [`editor.md`](editor.md)). At most 2 per article, and tags plus proposals at most 4 (`MAX_PROPOSED_TAGS`, `MAX_ARTICLE_TAGS` in `@needcode/db/rules`). The same format as tags: lowercase letters, digits and inner hyphens, up to 30 characters. A proposal that already exists as a `Tag` is saved as a normal tag.
- Only drafts and articles with changes requested can carry new proposals. **Tags are fixed once an article is published:** revisions store no tags, so an edit can't add one.
- Saves that add a proposal are rate-limited (`tagProposal`, 10 a day per user).
- Proposals are shown to the author only: in the editor and in Dashboard › My articles. Never on the public article page, the feed or OG images; public queries never select the field.
- The reviewer approves or drops each proposal in the admin app: approving creates the `Tag` and `ArticleTag` and removes the slug from `proposedTags`.

## Editing a published article: revisions

A published article is never changed directly by its author. Opening it in the editor edits an **`ArticleRevision`**, and the live article stays up until a reviewer approves the revision.

```
DRAFT ──submit──▶ PENDING ──▶ APPROVED | CHANGES_REQUESTED | REJECTED
CHANGES_REQUESTED ──resubmit──▶ PENDING
```

- The first change creates the revision (`DRAFT`); autosave then updates it, with the same compare-and-set on `updatedAt` as drafts.
- **At most one open revision per article** (`DRAFT`, `PENDING` or `CHANGES_REQUESTED`), enforced by a partial unique index (`ArticleRevision_one_open_per_article`). Two tabs starting an edit at once get one revision and one conflict.
- Only the **title and body** can be revised. Cover, topic and tags stay as published (see alternatives below).
- Submitting an edit identical to the live article is refused.
- While a revision is `PENDING`, the author can't change it.

### Approving a revision (admin app)

In one transaction:

1. Check `canTransitionRevision("PENDING", "APPROVED", …)`.
2. Copy `title` and `bodyMarkdown` to the article, and re-render: `bodyHtml` and `readingMinutes` from `renderMarkdown()` ([`markdown.md`](markdown.md)). Keep the article's `slug`: it is public now.
3. Set the revision to `APPROVED` with `reviewedAt`, conditional on it still being `PENDING`.
4. Add a `ReviewNote` with `revisionId` set.

Then call `POST /api/revalidate` for the article's paths.

## Reviewer notes

Reviewers write a `ReviewNote` (`decision`, optional `note`) for each decision, with `revisionId` set when it is about an edit. Authors see them:

- on **My articles**: the note to act on (changes requested or a rejection, on the article or its latest edit) is shown on the card, and every note is under "Review history";
- in the **editor**, when changes were requested;
- on the status page of an article that can't be edited.

Notes are shown as plain text, never as HTML, and **reviewers stay anonymous** to authors.

## My articles (`/dashboard`)

Every article the signed-in user wrote, newest change first (up to 100), with filters by status (`?status=drafts`, `review`, `changes`, `published`, `rejected`, `archived`) and counts. Each card shows the status, topic, dates (started, updated, submitted, published), the state of any open edit and the reviewer notes. Code: `app/dashboard/page.tsx`, `lib/articles/dashboard.ts`.

## Tests

- `packages/db/src/article-status.test.ts`: every transition rule.
- `packages/db/src/revisions.test.ts` and `apps/web/lib/articles/review-flow.db.test.ts`: against a real database (`TEST_DATABASE_URL`, set in CI's database job). Submitting, resubmitting, refusals, revisions, the two-tab race and the dashboard.

## Decisions and alternatives

- **Revisions cover title and body only**, because that is what `ArticleRevision` stores. To let authors change the cover or tags of a published article too, add those columns to `ArticleRevision` and apply them on approval.
- **No "withdraw" for a submitted article.** It is simple to add (`SUBMITTED` → `DRAFT` by the author, before a reviewer opens it) if authors ask for it.
- **Reviewers are anonymous** to authors, to keep feedback about the writing. Showing reviewer names would only change the note component.
- **Submitting has no confirmation step**, since nothing goes public without review. A confirmation dialog could restate the licence if that seems worth it.
