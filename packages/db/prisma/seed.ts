// Seeds sample data for local development and preview deploys.
// Idempotent: safe to run again; it updates seed rows in place and never deletes your own data.
// Run with `pnpm db:seed`.
import { pathToFileURL } from "node:url";
import { getDb } from "../src/client";
import { featureArticle } from "../src/featuring";
import type { PrismaClient } from "../src/generated/prisma/client";
import { readingMinutes } from "../src/reading-time";
import * as data from "./seed/data";

export async function seed(db: PrismaClient): Promise<void> {
  // ── Users ──
  const userIds = new Map<string, string>();
  for (const u of data.users) {
    const profile = {
      name: u.name,
      username: u.username,
      role: u.role,
      bio: u.bio ?? null,
      location: u.location ?? null,
      websiteUrl: u.websiteUrl ?? null,
    };
    const user = await db.user.upsert({
      where: { email: `${u.username}@example.com` },
      create: {
        ...profile,
        email: `${u.username}@example.com`,
        googleSub: `seed-${u.username}`,
        createdAt: new Date(u.joinedAt),
      },
      update: profile,
      select: { id: true },
    });
    userIds.set(u.username, user.id);
  }
  const userId = (username: string) => must(userIds.get(username), `user ${username}`);

  // ── Tags and badges ──
  const tagIds = new Map<string, string>();
  for (const t of data.tags) {
    const fields = { name: t.name, description: t.description ?? null };
    const tag = await db.tag.upsert({
      where: { slug: t.slug },
      create: { slug: t.slug, ...fields },
      update: fields,
    });
    tagIds.set(t.slug, tag.id);
  }
  const badgeIds = new Map<string, string>();
  for (const b of data.badges) {
    const fields = { name: b.name, description: b.description };
    const badge = await db.badge.upsert({
      where: { slug: b.slug },
      create: { slug: b.slug, ...fields },
      update: fields,
    });
    badgeIds.set(b.slug, badge.id);
  }

  // ── Tracks and topics ──
  // Never reset featuredArticleId here: that only changes through featureArticle().
  const topicIds = new Map<string, string>();
  for (const [trackPosition, t] of data.tracks.entries()) {
    const trackFields = { title: t.title, description: t.description, position: trackPosition };
    const track = await db.track.upsert({
      where: { slug: t.slug },
      create: { slug: t.slug, ...trackFields, publishedAt: new Date() },
      update: trackFields,
    });
    for (const [position, topic] of t.topics.entries()) {
      const fields = {
        title: topic.title,
        summary: topic.summary,
        position,
        needsBetterArticle: topic.needsBetterArticle ?? false,
      };
      const row = await db.topic.upsert({
        where: { trackId_slug: { trackId: track.id, slug: topic.slug } },
        create: { trackId: track.id, slug: topic.slug, ...fields },
        update: fields,
      });
      topicIds.set(`${t.slug}/${topic.slug}`, row.id);
    }
  }
  const topicId = (key: string) => must(topicIds.get(key), `topic ${key}`);

  // ── Articles ──
  const articleIds = new Map<string, string>();
  const waitingSince = new Date("2026-11-25T09:00:00Z");
  for (const a of data.articles) {
    const publishedAt = a.publishedAt ? new Date(a.publishedAt) : null;
    const submitted = a.status !== "DRAFT";
    const fields = {
      topicId: a.topic ? topicId(a.topic) : null,
      title: a.title,
      bodyMarkdown: a.body,
      // Rendered by the Markdown pipeline (#14) once it exists.
      bodyHtml: null,
      status: a.status,
      rankInTopic: a.rankInTopic ?? null,
      readingMinutes: readingMinutes(a.body),
      publishedAt,
      submittedAt: submitted ? (publishedAt ?? waitingSince) : null,
    };
    const authorId = userId(a.author);
    const article = await db.article.upsert({
      where: { authorId_slug: { authorId, slug: a.slug } },
      create: { authorId, slug: a.slug, ...fields, createdAt: publishedAt ?? waitingSince },
      update: fields,
      select: { id: true },
    });
    articleIds.set(a.key, article.id);

    const wanted = a.tags.map((slug) => must(tagIds.get(slug), `tag ${slug}`));
    await db.articleTag.deleteMany({ where: { articleId: article.id, tagId: { notIn: wanted } } });
    await db.articleTag.createMany({
      data: wanted.map((tagId) => ({ articleId: article.id, tagId })),
      skipDuplicates: true,
    });
  }
  const articleId = (key: string) => must(articleIds.get(key), `article ${key}`);

  // Featuring awards the Featured Author badge in the same transaction.
  const adminId = userId("needcode");
  for (const a of data.articles.filter((x) => x.featured)) {
    await featureArticle(db, {
      topicId: topicId(must(a.topic, `topic for ${a.key}`)),
      articleId: articleId(a.key),
      actorId: adminId,
    });
  }

  // Series: found by author and title, so seeding twice keeps one.
  for (const sr of data.series) {
    const authorId = userId(sr.author);
    const found = await db.series.findFirst({
      where: { authorId, title: sr.title },
      select: { id: true },
    });
    const { id } =
      found ??
      (await db.series.create({ data: { authorId, title: sr.title }, select: { id: true } }));
    for (const [position, key] of sr.parts.entries()) {
      await db.article.update({
        where: { id: articleId(key) },
        data: { seriesId: id, seriesPosition: position },
      });
    }
  }

  // First Article badge for everyone with a published article, linked to their earliest one.
  const firstArticleBadge = must(badgeIds.get("first-article"), "badge first-article");
  const firsts = new Map<string, string>();
  for (const a of [...data.articles]
    .filter((x) => x.publishedAt)
    .sort((x, y) => x.publishedAt!.localeCompare(y.publishedAt!))) {
    if (!firsts.has(a.author)) firsts.set(a.author, articleId(a.key));
  }
  for (const [author, firstId] of firsts) {
    await db.userBadge.upsert({
      where: {
        userId_badgeId_articleId: {
          userId: userId(author),
          badgeId: firstArticleBadge,
          articleId: firstId,
        },
      },
      create: { userId: userId(author), badgeId: firstArticleBadge, articleId: firstId },
      update: {},
    });
  }
  for (const b of data.extraBadges) {
    const where = {
      userId: userId(b.user),
      badgeId: must(badgeIds.get(b.badge), `badge ${b.badge}`),
      articleId: null,
    };
    if (!(await db.userBadge.findFirst({ where }))) await db.userBadge.create({ data: where });
  }

  // ── Review notes ──
  for (const n of data.reviewNotes) {
    const fields = {
      articleId: articleId(n.article),
      reviewerId: userId(n.reviewer),
      decision: n.decision,
      note: n.note,
    };
    await db.reviewNote.upsert({
      where: { id: n.id },
      create: { id: n.id, ...fields },
      update: fields,
    });
  }

  // ── Community ──
  for (const c of data.comments) {
    const fields = {
      articleId: articleId(c.article),
      authorId: userId(c.author),
      parentId: c.parent ?? null,
      body: c.body,
    };
    await db.comment.upsert({
      where: { id: c.id },
      create: { id: c.id, ...fields, createdAt: new Date(c.at) },
      update: fields,
    });
  }
  await db.commentLike.createMany({
    data: data.commentLikes.map((l) => ({ userId: userId(l.user), commentId: l.comment })),
    skipDuplicates: true,
  });
  await db.reaction.createMany({
    data: data.reactions.map((r) => ({
      userId: userId(r.user),
      articleId: articleId(r.article),
      type: r.type,
    })),
    skipDuplicates: true,
  });
  await db.bookmark.createMany({
    data: data.bookmarks.map((b) => ({ userId: userId(b.user), articleId: articleId(b.article) })),
    skipDuplicates: true,
  });
  await db.follow.createMany({
    data: data.follows.map((f) => ({
      followerId: userId(f.follower),
      followingId: userId(f.following),
    })),
    skipDuplicates: true,
  });
  await db.tagFollow.createMany({
    data: data.tagFollows.map((f) => ({
      userId: userId(f.user),
      tagId: must(tagIds.get(f.tag), `tag ${f.tag}`),
    })),
    skipDuplicates: true,
  });
  await db.trackProgress.createMany({
    data: data.progress.map((p) => ({ userId: userId(p.user), topicId: topicId(p.topic) })),
    skipDuplicates: true,
  });
}

function must<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null)
    throw new Error(`Seed data is inconsistent: missing ${what}.`);
  return value;
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed with NODE_ENV=production: the seed creates fake users.");
  }
  const db = getDb();
  try {
    await seed(db);
    const [users, articles, topics] = await Promise.all([
      db.user.count(),
      db.article.count(),
      db.topic.count(),
    ]);
    console.log(`Seeded: ${users} users, ${topics} topics, ${articles} articles.`);
  } finally {
    await db.$disconnect();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
