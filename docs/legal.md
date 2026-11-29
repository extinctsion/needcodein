# Legal pages

`/terms`, `/privacy`, `/code-of-conduct` and `/licence` (PRD §5.9, issue #33), linked from the site footer.

- Text: Markdown strings in `apps/web/lib/legal/*.ts`. Edit those; the pages (`apps/web/app/<page>/page.tsx`) only set the title and metadata.
- Rendered with `renderMarkdown()` inside a `"use cache"` function by `components/legal-page.tsx`, so the pages are fully prerendered.
- The privacy policy describes what the code stores (Google scopes, sessions, cookies, rate-limit hashes, services). **Update it in the same pull request** when that changes (`docs/auth.md`, `docs/security.md`, `packages/db`).
- The Code of Conduct is adapted from Contributor Covenant 2.1 (CC BY 4.0); keep its attribution section.
- These texts are drafts written for an open-source project, not legal advice. Have them reviewed before relying on them.
