# needcode.in — Product Requirements Document

| | |
| --- | --- |
| **Repo** | `extinctsion/needcodein` (public, MIT) |
| **Companion repo** | `extinctsion/needcodeadmin` (private): admin panel at admin.needcode.in |
| **Owner** | Adi (@extinctsion) |
| **Status** | Draft for review |
| **Last updated** | 2026-11-29 |

---

## 1. Summary

needcode.in is an open-source community for **system design and DSA articles**, combining a dev.to-style writing community with Hello Interview-style learning structure.

The needcode team seeds the site with articles for each **topic** (for example "Design Twitter" or "Sliding window"). Anyone can then write their own article for a topic. When a community article is better than the current one, admins make it the topic's **featured article**. The previous article is never deleted: it moves under "Other approaches" and its author keeps their credit and badge.

The current LeetCode profile analyzer is retired, because it depends on LeetCode's unofficial APIs.

## 2. Goals and non-goals

### Goals
1. Give interview candidates one high-quality, curated article per topic, organised into learning tracks.
2. Let the community improve that content, with clear credit and badges for contributors.
3. Run as a real open-source project that outside contributors can set up locally in minutes.
4. Load fast and rank well in search: articles are static pages.

### Non-goals (for now)
- AI features, LeetCode integration or coding judges.
- Paid plans or paywalls.
- Email notifications (planned for Phase 2).
- A native mobile app. The site is responsive and works well on phones.

### Success measures (proposed; confirm targets after launch)
- Number of community submissions per month, and the share that get published.
- Number of topics with a community-written featured article.
- Returning readers per week and learning-track completions.
- Number of outside contributors with a merged pull request.

## 3. Users

| User | What they need |
| --- | --- |
| **Reader** (often signed out) | Find a topic fast, read a clear article, follow a track in order |
| **Writer** (signed in) | Write in Markdown with diagrams, submit for a topic, get feedback, earn credit |
| **Community member** | Comment, react, bookmark, follow authors and tags, get notified |
| **Open-source contributor** | Clone the repo, run it locally with seed data, pick up an issue |
| **Admin / reviewer** | Uses admin.needcode.in (see the admin repo's PRD). Also signs in here, as a normal account with a role |

## 4. Core concepts

- **Track:** an ordered learning path. Two tracks at launch: **System Design** and **DSA Patterns**. Admins add more from the admin app; a new track stays hidden until it is published (`publishedAt`).
- **Topic:** one subject within a track, such as "Design Twitter". It has a stable URL like `/system-design/twitter` and a position in its track.
- **Article:** written by a user. It can belong to a topic or stand alone as a general post.
- **Featured article:** a topic has at most one. Its URL always shows that article.
- **Alternatives:** the topic's other published articles, in an order set by admins.
- **Badge:** an award shown on a profile. "Featured Author" is given when an article becomes featured, and is kept after that article is replaced.

### Article lifecycle

```
DRAFT ──submit──▶ SUBMITTED ──reviewer opens──▶ IN_REVIEW
                                                 │
        ┌────────────── changes requested ◀──────┤
        ▼                                        ├──▶ REJECTED
   CHANGES_REQUESTED ──resubmit──▶ SUBMITTED      └──▶ PUBLISHED (featured or alternative)
PUBLISHED ──admin──▶ ARCHIVED (hidden, never hard-deleted)
```

- Articles with no topic also go through review in the MVP, to keep spam out. This can be relaxed later for trusted authors.
- Admin and team articles can be published directly from the admin panel.
- Editing a published article creates a new revision that needs review. The live version stays up until the revision is approved.

## 5. MVP scope (milestone: **M1 – Launch**)

### 5.1 Accounts and auth
- Sign in with **Google**, using our own OAuth 2.0 + PKCE code. No third-party auth library.
- Database sessions: a random session ID in an `httpOnly`, `Secure`, `SameSite=Lax` cookie scoped to `needcode.in`. Sessions are stored in the `Session` table and can be revoked.
- A user profile is created on first sign-in: name, avatar and email from Google, plus a unique username the user picks.
- Roles: `USER`, `REVIEWER`, `ADMIN`. The first admin is set directly in the database (see `docs/` for the command). After that, admins add and remove reviewers and make other admins in the admin app.
- Sign out and "sign out of all devices".

### 5.2 Home feed and search
- Feed with three sorts: **Relevant** (default), **Latest** and **Top** (week, month or all time).
- Tag filter chips, plus a featured-article card at the top.
- Sidebar: learning tracks, "Can you write it better?" (topics without a featured community article, or those admins flag) and trending tags.
- **Search** across article titles, bodies, tags and topics, using Postgres full-text search with highlighted matches.
- Infinite scroll or "Load more", with server-rendered first pages.

### 5.3 Article page
- Featured banner when the article is featured, plus breadcrumb, title, tags, author with badges, dates and reading time.
- Rendered Markdown: headings, code blocks with syntax highlighting, tables, images, callouts and **Mermaid diagrams**.
- Table of contents generated from the headings, highlighting the section being read.
- Reactions: **Like** and **Insightful** (one each per user), **Save** (bookmark) and Share.
- "Other approaches" list for the topic, plus "Next in track".
- Comments (5.6).
- Statically generated with ISR, revalidated when the article, its topic's featured article or its reactions change (reaction counts can lag by a short interval).

### 5.4 Editor and submission
- Markdown editor with a toolbar (bold, italic, heading, link, code, image, Mermaid) and **Write / Preview** tabs.
- Title, cover image (optional), topic picker (optional) and up to 4 tags.
- Autosaves drafts.
- Image upload to **Cloudflare R2** through presigned URLs: type and size checked on the server, max 5 MB, images only.
- Submit for review, then status tracking in **Dashboard › My articles**: Draft, Submitted, Changes requested (with reviewer notes), Published, Rejected.

### 5.5 Profiles and badges
- Public profile at `/@username`: avatar, bio, location, links (GitHub, LinkedIn, website), join date and stats (articles, featured, reactions, followers).
- Badges grid. Earned badges link to the article that earned them.
- Tabs: Posts, Comments, Bookmarks (bookmarks are visible only to their owner).
- Settings: edit profile, username, theme preference.

### 5.6 Comments and reactions
- Threaded comments with one level of replies. Markdown-lite: bold, italic, code and links only.
- Like a comment, and edit or delete your own.
- **Report** a comment or article. Reports go to the admin moderation queue.
- Basic per-user rate limits on comments and reports.

### 5.7 Follow and notifications
- Follow users and tags. A "Following" option in the feed sort.
- **In-app notifications** (bell icon with unread count) for:
  - Review results: approved, featured, changes requested, rejected.
  - Badges earned.
  - Replies to your comments and comments on your articles.
  - New followers.
  - New articles from people you follow (batched).
- Mark one or all as read.

### 5.8 Learning tracks
- Track pages list topics in admin-defined order, each showing its featured article.
- Signed-in users can mark topics complete, with a progress bar per track.
- "Next in track" link at the end of each featured article.

### 5.9 Site-wide
- Light and dark themes (follows the system by default, with a toggle). Fully responsive.
- Accessibility target: WCAG 2.2 AA. Keyboard reachable, visible focus, 4.5:1 text contrast, 44px touch targets.
- SEO: per-page metadata, Open Graph images, `sitemap.xml`, `robots.txt`, canonical URLs, and Article structured data (JSON-LD).
- Brand assets and favicons from the design (`public/`).
- Old analyzer URLs are not redirected: the analyzer is retired and its pages return 404.
- Legal pages: Terms, Privacy, Code of Conduct.
- **Article licence:** all published article text is licensed **CC BY-SA 4.0**. The editor states this before submit, and every article page shows it in the footer with the author's name. The site's code stays MIT.

## 6. Later milestones

| Milestone | Scope |
| --- | --- |
| **M2 – Grow** | Series (multi-part posts, #38). Deferred for now: email notifications and weekly digest, Excalidraw embeds in the editor, RSS feeds, trusted-author fast lane, username changes |
| **M3 – Engage** | Article revisions shown as diffs, co-authors, polls in articles, public contributor leaderboard |
| **Later** | Company and interview-round tags, search with typo tolerance (Meilisearch or similar), i18n |

## 7. Data model (shared Prisma schema)

The schema lives in this repo in `packages/db` and is published as **`@needcode/db`** (§8.3). Main models:

| Model | Key fields / notes |
| --- | --- |
| `User` | id, email (unique), googleSub (unique), username (unique), name, avatarUrl, bio, links, role, bannedAt, deletedAt, createdAt |
| `Session` | id (hashed), userId, expiresAt, userAgent, ip, app (`WEB` or `ADMIN`) |
| `Track` | id, slug, title, description, position, publishedAt? (null hides it from the public site) |
| `Topic` | id, trackId, slug, title, summary, position, featuredArticleId (nullable, unique), needsBetterArticle |
| `Article` | id, authorId, topicId?, slug, title, coverUrl, bodyMarkdown, bodyHtml (sanitized, cached), status, rankInTopic, readingMinutes, publishedAt, scheduledFor?, assigneeId?, assignedAt, proposedTags (new tag slugs awaiting admin approval), search vector |
| `ArticleRevision` | id, articleId, bodyMarkdown, title, status, assigneeId?, assignedAt, createdAt (pending edits to live articles) |
| `Tag`, `ArticleTag`, `TagFollow` | tags and who follows them |
| `Comment` | id, articleId, authorId, parentId?, body, hiddenAt, deletedAt |
| `Reaction` | userId, articleId, type (`LIKE`, `INSIGHTFUL`); unique on all three |
| `CommentLike`, `Bookmark`, `Follow` | join tables with unique pairs |
| `Notification` | id, userId, type, payload JSON, readAt, createdAt |
| `Badge`, `UserBadge` | badge definitions; awards with articleId? and awardedById |
| `TrackProgress` | userId, topicId, completedAt |
| `ReviewNote` | id, articleId, reviewerId, note, decision, createdAt |
| `ReplyTemplate` | id, title, body, decision?, createdById, createdAt, updatedAt (saved review notes, admin app only) |
| `Report` | id, reporterId, target type and id, reason, status |
| `AuditLog` | id, actorId, action, target, before/after JSON, createdAt (written by the admin app) |
| `MediaAsset` | id, ownerId, r2Key, mime, bytes, width, height |

Rules enforced in the database where possible:
- One featured article per topic (unique `featuredArticleId`).
- Unique reactions, bookmarks and follows.
- Featuring an article and awarding its badge happen in **one transaction**.

Reviewer assignments (`assigneeId`) and reply templates are admin-only data: public queries never select them. Proposed tags (`Article.proposedTags`) are seen only by the author and admins; a `Tag` row is created only when an admin approves one during review. An article has at most 4 tags (approved plus proposed), and at most 2 proposed (`MAX_ARTICLE_TAGS` and `MAX_PROPOSED_TAGS` in `@needcode/db/rules`).

## 8. Architecture

### 8.1 Stack
- **Next.js (App Router, TypeScript)** for pages, server actions and route handlers. No separate backend.
- **Prisma** with **Neon Postgres**: pooled connection string at runtime, direct URL for migrations.
- **Cloudflare R2** for images, served through a custom domain (`media.needcode.in`) with caching.
- Tailwind CSS with design tokens matching the design canvas (Ivory, Slate, Clay; Source Serif 4, Inter, JetBrains Mono).
- Markdown pipeline: remark/rehype, **rehype-sanitize** with a strict allowlist, Shiki for code, Mermaid rendered on the client in a safe mode.
- Hosted on **Netlify**, with Next.js runtime support for ISR and server functions.

### 8.2 Repo layout (pnpm workspace)

```
needcodein/
├─ apps/web/            # needcode.in (Next.js)
├─ packages/db/         # Prisma schema, migrations, client → published as @needcode/db
├─ packages/markdown/   # Markdown renderer for both apps → published as @needcode/markdown
├─ packages/config/     # shared tsconfig / eslint / tailwind preset (optional)
├─ docs/                # PRD, architecture, ADRs
├─ CLAUDE.md            # guide for AI and human contributors
└─ .github/             # CI, issue templates, CONTRIBUTING, CODE_OF_CONDUCT
```

### 8.3 Sharing with the admin repo
- **This repo owns the schema and migrations.** Migrations run only from this repo's deploy pipeline.
- On each release, CI publishes `@needcode/db` (Prisma schema, generated client and helpers) to **GitHub Packages** with a semver version. GitHub requires the owner's scope, so it is published as `@extinctsion/needcode-db` and installed under the `@needcode/db` name with a pnpm alias (`docs/db-package.md`). The admin repo pins a version.
- Changes to the schema are made here first. The admin repo then bumps its dependency.
- **Revalidation:** after an admin action changes public content, the admin app calls `POST needcode.in/api/revalidate` with a shared secret and the paths or tags to refresh.
- Nothing about admin internals or secrets lives in this repo.

### 8.4 Security
- All admin and role checks run on the server. The code is public, so it must be safe to read.
- CSRF protection for state-changing requests (SameSite cookies plus an origin check on server actions and route handlers).
- Rate limiting on auth, comments, reactions, reports and uploads.
- A Content Security Policy that allows only our own domains, R2 and Google sign-in.
- Secrets live only in Netlify and GitHub environment variables. `.env.example` lists names, never values.

### 8.5 Environments
- **Local:** Docker Postgres or a personal Neon branch, with seed data (tracks, topics, sample articles, users with each role). Google OAuth uses a dev client, or a "dev login" that only works when `NODE_ENV=development`.
- **Preview:** Netlify deploy previews per pull request, each using a Neon branch.
- **Production:** needcode.in.

## 9. Open-source project setup
- MIT licence, README with a screenshot and 5-minute setup, CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md (private vulnerability reports).
- Issue and pull request templates, plus labels: `good first issue`, `help wanted`, `area:*`, `type:*`.
- CI on every pull request: typecheck, lint, unit tests, Prisma validate and a build. Outside contributors never get production secrets.
- Conventional commits and a changelog.

## 10. Non-functional requirements

| Area | Target |
| --- | --- |
| Performance | Article page LCP < 2.0 s on 4G; Lighthouse Performance ≥ 90 on article and home pages |
| Accessibility | WCAG 2.2 AA; axe checks in CI on key pages |
| Reliability | Graceful errors; no data loss on autosave |
| Privacy | Store only what Google sign-in gives plus what users enter. Deleting an account removes personal data; the user's articles (featured ones included) and comments stay up, credited to **"Deleted user"** |
| SEO | Every published article indexed with canonical URL and structured data |

## 11. Decisions and open questions

### Decided (2026-11-28)
- Article text is licensed CC BY-SA 4.0 (§5.9).
- Only admins can feature an article.
- A deleted account's articles stay up as "Deleted user" (§10).
- Only the first admin is set in the database; role management is in the admin app (§5.1).

### Open
1. **Username format:** allow changes later? If yes, keep redirects from old profile URLs.
2. **"Relevant" feed ranking:** start with a simple recency × reactions score, and tune it later?

## 12. Design reference
UI designs: home feed, article, editor, profile with badges and admin screens, in light, dark and mobile. Shared privately by the owner; key decisions are captured in this PRD.
