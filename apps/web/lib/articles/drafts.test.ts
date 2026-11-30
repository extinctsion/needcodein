import type { ArticleStatus, PrismaClient } from "@needcode/db";
import { beforeEach, describe, expect, it } from "vitest";
import { loadArticleForEditor, saveDraft, type DraftDeps } from "./drafts";

type ArticleRow = {
  id: string;
  authorId: string;
  status: ArticleStatus;
  slug: string;
  title: string;
  bodyMarkdown: string;
  coverUrl: string | null;
  topicId: string | null;
  proposedTags: string[];
  updatedAt: Date;
  createdAt: Date;
};

const MEDIA = "https://media.example";

/** Just enough of Prisma for saving and loading drafts. */
function fakeDb() {
  const articles = new Map<string, ArticleRow>();
  const articleTags = new Set<string>(); // "articleId|tagId"
  const tags = [
    { id: "t-sd", slug: "systemdesign", name: "System Design" },
    { id: "t-cache", slug: "caching", name: "Caching" },
  ];
  const topics = new Set(["topic-1"]);
  const media = new Map([
    [
      "images/mine.png",
      { ownerId: "u1", r2Key: "images/mine.png", confirmedAt: new Date() as Date | null },
    ],
    ["images/theirs.png", { ownerId: "u2", r2Key: "images/theirs.png", confirmedAt: new Date() }],
    ["images/pending.png", { ownerId: "u1", r2Key: "images/pending.png", confirmedAt: null }],
  ]);
  let next = 1;
  let failCreatesWithP2002 = 0;

  const pick = <T extends object>(row: T, select?: Record<string, unknown>) =>
    select
      ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k as keyof T]]))
      : { ...row };

  const db = {
    tag: {
      findMany: async ({ where }: { where?: { slug?: { in: string[] } } } = {}) =>
        tags.filter((t) => !where?.slug || where.slug.in.includes(t.slug)),
    },
    topic: {
      findFirst: async ({ where }: { where: { id: string } }) =>
        topics.has(where.id) ? { id: where.id } : null,
    },
    mediaAsset: {
      findUnique: async ({ where }: { where: { r2Key: string } }) => media.get(where.r2Key) ?? null,
    },
    article: {
      findFirst: async ({
        where,
        select,
      }: {
        where: { id: string; authorId: string };
        select?: Record<string, unknown>;
      }) => {
        const row = articles.get(where.id);
        if (!row || row.authorId !== where.authorId) return null;
        const result = pick(row, select) as Record<string, unknown>;
        if (select && "tags" in select) {
          result.tags = [...articleTags]
            .filter((key) => key.startsWith(`${row.id}|`))
            .map((key) => ({ tag: { slug: tags.find((t) => t.id === key.split("|")[1])!.slug } }));
        }
        return result;
      },
      findMany: async ({
        where,
      }: {
        where: { authorId: string; slug: { startsWith: string }; id?: { not: string } };
      }) =>
        [...articles.values()]
          .filter(
            (a) =>
              a.authorId === where.authorId &&
              a.slug.startsWith(where.slug.startsWith) &&
              a.id !== where.id?.not,
          )
          .map((a) => ({ slug: a.slug })),
      create: async ({
        data,
        select,
      }: {
        data: Omit<ArticleRow, "id">;
        select?: Record<string, unknown>;
      }) => {
        if (failCreatesWithP2002 > 0) {
          failCreatesWithP2002--;
          throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        }
        if (
          [...articles.values()].some((a) => a.authorId === data.authorId && a.slug === data.slug)
        ) {
          throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        }
        const row = { id: `a${next++}`, ...data } as ArticleRow;
        articles.set(row.id, row);
        return pick(row, select);
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; authorId: string; status: { in: ArticleStatus[] }; updatedAt: Date };
        data: Partial<ArticleRow>;
      }) => {
        const row = articles.get(where.id);
        if (
          !row ||
          row.authorId !== where.authorId ||
          !where.status.in.includes(row.status) ||
          row.updatedAt.getTime() !== where.updatedAt.getTime()
        ) {
          return { count: 0 };
        }
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    articleTag: {
      deleteMany: async ({
        where,
      }: {
        where: { articleId: string; tagId: { notIn: string[] } };
      }) => {
        for (const key of [...articleTags]) {
          const [articleId, tagId] = key.split("|");
          if (articleId === where.articleId && !where.tagId.notIn.includes(tagId!)) {
            articleTags.delete(key);
          }
        }
      },
      createMany: async ({ data }: { data: { articleId: string; tagId: string }[] }) => {
        for (const row of data) articleTags.add(`${row.articleId}|${row.tagId}`);
      },
    },
    reviewNote: { findFirst: async () => null },
    $transaction: async <T>(body: (tx: unknown) => Promise<T>) => body(db),
  };

  return {
    db: db as unknown as PrismaClient,
    topics,
    articles,
    articleTags,
    failNextCreates: (n: number) => {
      failCreatesWithP2002 = n;
    },
  };
}

const fields = (change: Record<string, unknown> = {}) => ({
  title: "Design Twitter",
  bodyMarkdown: "## Fan-out",
  coverUrl: null,
  topicId: null,
  tags: [],
  ...change,
});

let fake: ReturnType<typeof fakeDb>;
let deps: DraftDeps;
let clock: number;

beforeEach(() => {
  fake = fakeDb();
  clock = Date.parse("2026-11-28T10:00:00.000Z");
  deps = { db: fake.db, media: { publicUrl: MEDIA }, now: () => new Date((clock += 1000)) };
});

async function create(change: Record<string, unknown> = {}, author = "u1") {
  const result = await saveDraft(deps, author, {
    id: null,
    expectedUpdatedAt: null,
    fields: fields(change),
  });
  if (!result.ok) throw new Error(result.message);
  return result;
}

describe("saveDraft: new drafts", () => {
  it("creates a draft with a slug from the title and its tags", async () => {
    const result = await create({ tags: ["SystemDesign", "#caching"], topicId: "topic-1" });
    expect(result.status).toBe("DRAFT");
    const row = fake.articles.get(result.id)!;
    expect(row).toMatchObject({
      authorId: "u1",
      slug: "design-twitter",
      title: "Design Twitter",
      topicId: "topic-1",
      status: "DRAFT",
    });
    expect(row.updatedAt.toISOString()).toBe(result.updatedAt);
    expect([...fake.articleTags].sort()).toEqual([`${result.id}|t-cache`, `${result.id}|t-sd`]);
  });

  it("gives the author's second article with the same title its own slug", async () => {
    await create();
    const second = await create();
    const third = await create();
    expect(fake.articles.get(second.id)!.slug).toBe("design-twitter-2");
    expect(fake.articles.get(third.id)!.slug).toBe("design-twitter-3");
    // Another author can use the plain slug.
    const other = await create({}, "u2");
    expect(fake.articles.get(other.id)!.slug).toBe("design-twitter");
  });

  it("retries with a random suffix when another save takes the slug first", async () => {
    fake.failNextCreates(1);
    const result = await create();
    expect(fake.articles.get(result.id)!.slug).toMatch(/^design-twitter-[a-z0-9]+$/);
  });

  it("names untitled drafts 'untitled'", async () => {
    const result = await create({ title: "" });
    expect(fake.articles.get(result.id)!.slug).toBe("untitled");
  });
});

describe("saveDraft: updates", () => {
  it("updates the draft, its slug and its tags", async () => {
    const first = await create({ tags: ["systemdesign"] });
    const second = await saveDraft(deps, "u1", {
      id: first.id,
      expectedUpdatedAt: first.updatedAt,
      fields: fields({ title: "Design a URL shortener", tags: ["caching"] }),
    });
    expect(second).toMatchObject({ ok: true, id: first.id });
    expect(fake.articles.get(first.id)).toMatchObject({
      title: "Design a URL shortener",
      slug: "design-a-url-shortener",
    });
    expect([...fake.articleTags]).toEqual([`${first.id}|t-cache`]);
  });

  it("refuses to overwrite a newer save (another tab)", async () => {
    const first = await create();
    const fromTabA = await saveDraft(deps, "u1", {
      id: first.id,
      expectedUpdatedAt: first.updatedAt,
      fields: fields({ bodyMarkdown: "tab A" }),
    });
    expect(fromTabA.ok).toBe(true);
    const fromTabB = await saveDraft(deps, "u1", {
      id: first.id,
      expectedUpdatedAt: first.updatedAt, // stale
      fields: fields({ bodyMarkdown: "tab B" }),
    });
    expect(fromTabB).toMatchObject({ ok: false, problem: "conflict" });
    expect(fake.articles.get(first.id)!.bodyMarkdown).toBe("tab A");
  });

  it("requires the expected timestamp for an existing draft", async () => {
    const first = await create();
    const result = await saveDraft(deps, "u1", {
      id: first.id,
      expectedUpdatedAt: null,
      fields: fields(),
    });
    expect(result).toMatchObject({ ok: false, problem: "conflict" });
  });

  it("treats someone else's article as not found", async () => {
    const theirs = await create({}, "u2");
    const result = await saveDraft(deps, "u1", {
      id: theirs.id,
      expectedUpdatedAt: theirs.updatedAt,
      fields: fields({ bodyMarkdown: "hijack" }),
    });
    expect(result).toMatchObject({ ok: false, problem: "not_found" });
    expect(fake.articles.get(theirs.id)!.bodyMarkdown).toBe("## Fan-out");
  });

  it("refuses articles that are no longer drafts", async () => {
    for (const status of ["SUBMITTED", "IN_REVIEW", "PUBLISHED", "REJECTED", "ARCHIVED"] as const) {
      const draft = await create();
      fake.articles.get(draft.id)!.status = status;
      const result = await saveDraft(deps, "u1", {
        id: draft.id,
        expectedUpdatedAt: draft.updatedAt,
        fields: fields({ bodyMarkdown: "changed" }),
      });
      expect(result).toMatchObject({ ok: false, problem: "not_editable" });
    }
  });

  it("allows edits after changes were requested", async () => {
    const draft = await create();
    fake.articles.get(draft.id)!.status = "CHANGES_REQUESTED";
    const result = await saveDraft(deps, "u1", {
      id: draft.id,
      expectedUpdatedAt: draft.updatedAt,
      fields: fields({ bodyMarkdown: "fixed" }),
    });
    expect(result).toMatchObject({ ok: true, status: "CHANGES_REQUESTED" });
  });
});

describe("saveDraft: checks", () => {
  it("rejects invalid fields without saving", async () => {
    const result = await saveDraft(deps, "u1", {
      id: null,
      expectedUpdatedAt: null,
      fields: fields({ title: "x".repeat(151) }),
    });
    expect(result).toMatchObject({ ok: false, problem: "invalid", field: "title" });
    expect(fake.articles.size).toBe(0);
  });

  it("rejects tags and topics that don't exist", async () => {
    const tag = await saveDraft(deps, "u1", {
      id: null,
      expectedUpdatedAt: null,
      fields: fields({ tags: ["redis"] }),
    });
    expect(tag).toMatchObject({ ok: false, problem: "invalid", field: "tags" });
    const topic = await saveDraft(deps, "u1", {
      id: null,
      expectedUpdatedAt: null,
      fields: fields({ topicId: "nope" }),
    });
    expect(topic).toMatchObject({ ok: false, problem: "invalid", field: "topicId" });
  });

  it("keeps a topic the draft already has after its track is hidden", async () => {
    const draft = await create({ topicId: "topic-1" });
    fake.topics.delete("topic-1"); // The query no longer finds it, as for a hidden track.
    const saved = await saveDraft(deps, "u1", {
      id: draft.id,
      expectedUpdatedAt: draft.updatedAt,
      fields: fields({ topicId: "topic-1", title: "Edited" }),
    });
    expect(saved.ok).toBe(true);
  });

  it("only accepts the author's own confirmed uploads as a cover", async () => {
    const mine = await create({ coverUrl: `${MEDIA}/images/mine.png` });
    expect(fake.articles.get(mine.id)!.coverUrl).toBe(`${MEDIA}/images/mine.png`);

    for (const coverUrl of [
      `${MEDIA}/images/theirs.png`,
      `${MEDIA}/images/pending.png`,
      `${MEDIA}/images/missing.png`,
      "https://evil.example/images/mine.png",
      "javascript:alert(1)",
    ]) {
      const result = await saveDraft(deps, "u1", {
        id: null,
        expectedUpdatedAt: null,
        fields: fields({ coverUrl }),
      });
      expect(result, coverUrl).toMatchObject({ ok: false, problem: "invalid", field: "coverUrl" });
    }
  });

  it("refuses a cover when uploads aren't configured", async () => {
    const result = await saveDraft({ ...deps, media: null }, "u1", {
      id: null,
      expectedUpdatedAt: null,
      fields: fields({ coverUrl: `${MEDIA}/images/mine.png` }),
    });
    expect(result).toMatchObject({ ok: false, field: "coverUrl" });
  });
});

describe("saveDraft: proposed tags", () => {
  it("saves new tags as proposals next to existing tags", async () => {
    const result = await create({ tags: ["caching"], proposedTags: ["redis", "#Kafka"] });
    expect(fake.articles.get(result.id)!.proposedTags).toEqual(["redis", "kafka"]);
    expect([...fake.articleTags]).toEqual([`${result.id}|t-cache`]);
    const loaded = await loadArticleForEditor(fake.db, "u1", result.id);
    expect(loaded).toMatchObject({ tags: ["caching"], proposedTags: ["redis", "kafka"] });
  });

  it("refuses more than two proposals, or more than four tags in all", async () => {
    for (const change of [
      { proposedTags: ["redis", "kafka", "grpc"] },
      { tags: ["caching", "systemdesign"], proposedTags: ["redis", "kafka", "grpc"] },
    ]) {
      const result = await saveDraft(deps, "u1", {
        id: null,
        expectedUpdatedAt: null,
        fields: fields(change),
      });
      expect(result, JSON.stringify(change)).toMatchObject({
        ok: false,
        problem: "invalid",
        field: "tags",
      });
    }
    expect(fake.articles.size).toBe(0);
  });

  it("allows four tags when two of them are proposals", async () => {
    const result = await create({
      tags: ["caching", "systemdesign"],
      proposedTags: ["redis", "kafka"],
    });
    expect(fake.articles.get(result.id)!.proposedTags).toEqual(["redis", "kafka"]);
  });

  it("saves a proposal that matches an existing tag as a normal tag", async () => {
    const result = await create({ proposedTags: ["systemdesign", "redis"] });
    expect(fake.articles.get(result.id)!.proposedTags).toEqual(["redis"]);
    expect([...fake.articleTags]).toEqual([`${result.id}|t-sd`]);
  });

  it("rate-limits saves that add proposals, not saves that keep them", async () => {
    let calls = 0;
    let limited: string | null = null;
    deps.limitProposals = async () => {
      calls++;
      return limited;
    };
    const first = await create({ proposedTags: ["redis"] });
    expect(calls).toBe(1);
    // Autosaving the same proposal again doesn't count.
    const second = await saveDraft(deps, "u1", {
      id: first.id,
      expectedUpdatedAt: first.updatedAt,
      fields: fields({ bodyMarkdown: "more", proposedTags: ["redis"] }),
    });
    expect(second.ok).toBe(true);
    expect(calls).toBe(1);
    // A new one does, and is refused when over the limit.
    limited = "Slow down.";
    const third = await saveDraft(deps, "u1", {
      id: first.id,
      expectedUpdatedAt: second.ok ? second.updatedAt : null,
      fields: fields({ proposedTags: ["redis", "kafka"] }),
    });
    expect(third).toMatchObject({ ok: false, field: "tags", message: "Slow down." });
    expect(fake.articles.get(first.id)!.proposedTags).toEqual(["redis"]);
  });

  it("can't add proposals to a published article", async () => {
    const draft = await create();
    fake.articles.get(draft.id)!.status = "PUBLISHED";
    const result = await saveDraft(deps, "u1", {
      id: draft.id,
      expectedUpdatedAt: draft.updatedAt,
      fields: fields({ proposedTags: ["redis"] }),
    });
    expect(result).toMatchObject({ ok: false, problem: "not_editable" });
    expect(fake.articles.get(draft.id)!.proposedTags).toEqual([]);
  });
});

describe("loadArticleForEditor", () => {
  it("loads the author's own article with its tags", async () => {
    const draft = await create({ tags: ["systemdesign", "caching"] });
    const loaded = await loadArticleForEditor(fake.db, "u1", draft.id);
    expect(loaded).toEqual({
      id: draft.id,
      status: "DRAFT",
      updatedAt: draft.updatedAt,
      title: "Design Twitter",
      bodyMarkdown: "## Fan-out",
      coverUrl: null,
      topicId: null,
      tags: ["caching", "systemdesign"],
      proposedTags: [],
      revision: null,
      latestNote: null,
    });
  });

  it("returns null for someone else's article", async () => {
    const draft = await create({}, "u2");
    expect(await loadArticleForEditor(fake.db, "u1", draft.id)).toBeNull();
  });
});
