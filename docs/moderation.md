# Reports

Readers report an article or a comment, and the report goes to the admin app's moderation queue (PRD §5.6, issue #25; admin side: `needcodeadmin` issue 17). Code: [`lib/moderation/reports.ts`](../apps/web/lib/moderation/reports.ts), [`app/api/reports/route.ts`](../apps/web/app/api/reports/route.ts) and [`components/report-button.tsx`](../apps/web/components/report-button.tsx).

## Where readers find it

- **Article:** "Report" next to Share in the reaction bar.
- **Comment:** "Report" under every visible comment that isn't yours (yours show Edit and Delete instead).

Signed-out readers get a link to sign in and come back. The dialog asks for a reason (Spam, Abuse, Plagiarism, Something else) and an optional note, which is required for "Something else". Only moderators see the note.

## `POST /api/reports`

Body `{ "targetType": "ARTICLE" | "COMMENT", "targetId": "...", "reason": "SPAM" | "ABUSE" | "PLAGIARISM" | "OTHER", "note"?: "..." }`. Needs a username, same-origin only (`proxy.ts`), rate limited by the `report` policy (10 an hour per user, [security.md](security.md#rate-limiting)).

| Status | Body |
| --- | --- |
| 201 | `{ status: "created" }` |
| 200 | `{ status: "already_reported" }`: you already have an open report on it. Nothing changes. |
| 400 | `{ error, message }`: `invalid` (bad body), `own` (your own article or comment), `note_required`, `note_too_long` (over 1,000 characters) |
| 401 / 403 | signed out / no username yet |
| 404 | `not_found`: not a published article, or not a visible comment on one |
| 429 | rate limited |

## Rules

- **One open report per reader per target.** A repeat answers `already_reported`. Once moderators resolve or dismiss it, the reader can report it again. The check and insert run in one transaction under a Postgres advisory lock on (reporter, target), so two quick clicks can't open two reports. There is no unique index for this, because the rule only covers `OPEN` reports.
- **Only what readers can see** can be reported: published articles, and comments that aren't deleted or hidden on published articles.
- **Not your own** article or comment.

## The admin side

The admin app reads `Report` rows with `status = OPEN`, newest first (indexed on `status, createdAt`), and sets `status` to `RESOLVED` or `DISMISSED` with `resolvedById` and `resolvedAt`. Acting on a report (hiding a comment, archiving an article) happens there; see [database.md](database.md) for the columns.

## Tests

`lib/moderation/reports.db.test.ts` (real database): one open report per target, including two at once, reporting again after dismissal, notes, own content, hidden comments and unpublished articles. `app/api/reports/route.test.ts`: auth, rate limiting and validation.
