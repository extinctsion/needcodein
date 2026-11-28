import { AUTHOR_EDITABLE_ARTICLE_STATUSES } from "@needcode/db";
import { describe, expect, it } from "vitest";
import {
  BODY_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  hasContent,
  isEditableStatus,
  normalizeTag,
  parseTagList,
  savableTags,
  slugify,
  submissionProblem,
  validateDraft,
  EDITABLE_STATUSES,
  SUBMIT_MIN_BODY_LENGTH,
} from "./draft";

const valid = {
  title: "Design Twitter",
  bodyMarkdown: "## Hi",
  coverUrl: null,
  topicId: null,
  tags: ["systemdesign"],
};

describe("slugify", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("Design Twitter with a hybrid fan-out!")).toBe(
      "design-twitter-with-a-hybrid-fan-out",
    );
    expect(slugify("  Café & Crème brûlée ")).toBe("cafe-and-creme-brulee");
    expect(slugify("Don't repeat yourself")).toBe("dont-repeat-yourself");
    expect(slugify("C++ vs. C#")).toBe("c-vs-c");
  });

  it("falls back to 'untitled'", () => {
    expect(slugify("")).toBe("untitled");
    expect(slugify("！？")).toBe("untitled");
  });

  it("cuts long titles at a hyphen", () => {
    const slug = slugify("word ".repeat(40));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug).toMatch(/^word(-word)*$/);
  });
});

describe("tags", () => {
  it("normalizes", () => {
    expect(normalizeTag("  #Caching ")).toBe("caching");
    expect(normalizeTag("Dynamic Programming")).toBe("dynamic-programming");
  });

  it("parses comma-separated lists without repeats", () => {
    expect(parseTagList("systemdesign, #Caching,, caching , redis")).toEqual([
      "systemdesign",
      "caching",
      "redis",
    ]);
  });

  it("keeps only known tags, at most four", () => {
    const known = new Set(["a", "b", "c", "d", "e"]);
    expect(savableTags("a, zzz, b, c, d, e", known)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("validateDraft", () => {
  it("accepts and cleans a draft", () => {
    const result = validateDraft({
      ...valid,
      title: "  Design\n Twitter  ",
      bodyMarkdown: "a\r\nb",
      tags: ["#SystemDesign", "systemdesign"],
      topicId: "",
      coverUrl: "",
    });
    expect(result).toEqual({
      ok: true,
      fields: {
        title: "Design Twitter",
        bodyMarkdown: "a\nb",
        coverUrl: null,
        topicId: null,
        tags: ["systemdesign"],
      },
    });
  });

  it("allows an empty draft", () => {
    expect(validateDraft({ ...valid, title: "", bodyMarkdown: "", tags: [] }).ok).toBe(true);
  });

  it.each([
    [{ title: "x".repeat(TITLE_MAX_LENGTH + 1) }, "title"],
    [{ title: 3 }, "title"],
    [{ bodyMarkdown: "x".repeat(BODY_MAX_LENGTH + 1) }, "bodyMarkdown"],
    [{ bodyMarkdown: null }, "bodyMarkdown"],
    [{ coverUrl: 42 }, "coverUrl"],
    [{ topicId: { id: "x" } }, "topicId"],
    [{ tags: "a,b" }, "tags"],
    [{ tags: ["a", "b", "c", "d", "e"] }, "tags"],
    [{ tags: ["no_underscores"] }, "tags"],
    [{ tags: [1] }, "tags"],
  ])("rejects %j", (change, field) => {
    const result = validateDraft({ ...valid, ...change });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem.field).toBe(field);
  });

  it("rejects input that isn't an object", () => {
    expect(validateDraft(null).ok).toBe(false);
    expect(validateDraft("draft").ok).toBe(false);
  });

  it("only allows known tags when given", () => {
    const known = new Set(["systemdesign"]);
    expect(validateDraft(valid, { knownTags: known }).ok).toBe(true);
    const result = validateDraft({ ...valid, tags: ["redis"] }, { knownTags: known });
    expect(result).toMatchObject({ ok: false, problem: { field: "tags" } });
  });
});

describe("statuses", () => {
  it("lets writers edit drafts and articles with changes requested only", () => {
    expect(isEditableStatus("DRAFT")).toBe(true);
    expect(isEditableStatus("CHANGES_REQUESTED")).toBe(true);
    for (const status of ["SUBMITTED", "IN_REVIEW", "REJECTED", "PUBLISHED", "ARCHIVED"] as const) {
      expect(isEditableStatus(status)).toBe(false);
    }
  });
});

describe("hasContent", () => {
  const empty = { title: "", bodyMarkdown: "", coverUrl: null, topicId: null, tags: [] };
  it("is false for an untouched editor", () => {
    expect(hasContent(empty)).toBe(false);
    expect(hasContent({ ...empty, title: "   " })).toBe(false);
  });
  it("is true once anything is set", () => {
    expect(hasContent({ ...empty, bodyMarkdown: "x" })).toBe(true);
    expect(hasContent({ ...empty, topicId: "t1" })).toBe(true);
  });
});

describe("submissionProblem", () => {
  const body = "x".repeat(SUBMIT_MIN_BODY_LENGTH);
  it("needs a title and enough text", () => {
    expect(submissionProblem({ title: "Design Twitter", bodyMarkdown: body })).toBeNull();
    expect(submissionProblem({ title: "   ", bodyMarkdown: body })).toMatch(/title/);
    expect(
      submissionProblem({ title: "Design Twitter", bodyMarkdown: ` ${body.slice(1)} ` }),
    ).toMatch(/at least/);
  });
});

it("matches the shared rules in @needcode/db", () => {
  expect([...EDITABLE_STATUSES]).toEqual([...AUTHOR_EDITABLE_ARTICLE_STATUSES]);
});
