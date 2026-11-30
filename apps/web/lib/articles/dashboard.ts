import {
  OPEN_REVISION_STATUSES,
  type ArticleStatus,
  type PrismaClient,
  type RevisionStatus,
} from "@needcode/db";
import type { ReviewNoteView } from "./draft";

// "My articles": the signed-in author's articles with their status, dates and reviewer notes.

export const DASHBOARD_FILTERS = {
  all: { label: "All", statuses: null },
  drafts: { label: "Drafts", statuses: ["DRAFT"] },
  review: { label: "In review", statuses: ["SUBMITTED", "IN_REVIEW"] },
  changes: { label: "Changes requested", statuses: ["CHANGES_REQUESTED"] },
  // Approved and waiting for its publish time: not live yet, so not under "Published".
  scheduled: { label: "Scheduled", statuses: ["SCHEDULED"] },
  published: { label: "Published", statuses: ["PUBLISHED"] },
  rejected: { label: "Rejected", statuses: ["REJECTED"] },
  archived: { label: "Archived", statuses: ["ARCHIVED"] },
} as const satisfies Record<string, { label: string; statuses: readonly ArticleStatus[] | null }>;

export type DashboardFilter = keyof typeof DASHBOARD_FILTERS;

export function parseDashboardFilter(value: unknown): DashboardFilter {
  return typeof value === "string" && Object.hasOwn(DASHBOARD_FILTERS, value)
    ? (value as DashboardFilter)
    : "all";
}

/** Shown at most. Authors with more see the newest; paging can come when someone gets there. */
export const DASHBOARD_LIMIT = 100;

export type DashboardArticle = {
  id: string;
  title: string;
  slug: string;
  status: ArticleStatus;
  topic: { title: string; track: string } | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  publishedAt: string | null;
  /** SCHEDULED articles: when they go live. */
  scheduledFor: string | null;
  /** New tags the author proposed, waiting for an admin. Only the author sees these. */
  proposedTags: string[];
  /** Published articles: the open edit, if any. */
  revision: { status: RevisionStatus; updatedAt: string } | null;
  /**
   * The note the author should act on, if any: changes requested or a rejection, on the article
   * or (for a published article) on its latest edit.
   */
  highlightedNote: (ReviewNoteView & { onEdit: boolean }) | null;
  /** Every note, newest first. */
  notes: (ReviewNoteView & { onEdit: boolean })[];
};

export type Dashboard = {
  articles: DashboardArticle[];
  /** Articles per filter, for the filter chips. */
  counts: Record<DashboardFilter, number>;
};

export async function loadDashboard(
  db: PrismaClient,
  authorId: string,
  filter: DashboardFilter,
): Promise<Dashboard> {
  const statuses = DASHBOARD_FILTERS[filter].statuses;
  const [rows, grouped] = await Promise.all([
    db.article.findMany({
      where: { authorId, ...(statuses ? { status: { in: [...statuses] } } : {}) },
      orderBy: { updatedAt: "desc" },
      take: DASHBOARD_LIMIT,
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        submittedAt: true,
        publishedAt: true,
        scheduledFor: true,
        proposedTags: true,
        topic: { select: { title: true, track: { select: { title: true } } } },
        revisions: {
          where: { status: { in: [...OPEN_REVISION_STATUSES] } },
          select: { id: true, status: true, updatedAt: true },
          take: 1,
        },
        reviewNotes: {
          orderBy: { createdAt: "desc" },
          take: 20,
          select: { decision: true, note: true, createdAt: true, revisionId: true },
        },
      },
    }),
    db.article.groupBy({ by: ["status"], where: { authorId }, _count: { _all: true } }),
  ]);

  const perStatus = new Map(grouped.map((group) => [group.status, group._count._all]));
  const counts = Object.fromEntries(
    Object.entries(DASHBOARD_FILTERS).map(([key, { statuses: wanted }]) => [
      key,
      wanted
        ? wanted.reduce((sum, status) => sum + (perStatus.get(status) ?? 0), 0)
        : [...perStatus.values()].reduce((sum, n) => sum + n, 0),
    ]),
  ) as Record<DashboardFilter, number>;

  const articles = rows.map((row): DashboardArticle => {
    const revision = row.status === "PUBLISHED" ? (row.revisions[0] ?? null) : null;
    const notes = row.reviewNotes.map((note) => ({
      decision: note.decision,
      note: note.note,
      createdAt: note.createdAt.toISOString(),
      onEdit: note.revisionId !== null,
    }));

    // What needs the author's attention now.
    let highlighted: (typeof notes)[number] | undefined;
    if (row.status === "CHANGES_REQUESTED" || row.status === "REJECTED") {
      highlighted = notes.find((note) => !note.onEdit && note.decision === row.status);
    } else if (row.status === "PUBLISHED") {
      const openId = revision?.id;
      const latestOnEdit = row.reviewNotes.find((note) => note.revisionId !== null);
      if (revision?.status === "CHANGES_REQUESTED") {
        const index = row.reviewNotes.findIndex((note) => note.revisionId === openId);
        highlighted = index === -1 ? undefined : notes[index];
      } else if (!revision && latestOnEdit?.decision === "REJECTED") {
        highlighted = notes[row.reviewNotes.indexOf(latestOnEdit)];
      }
    }

    return {
      id: row.id,
      title: row.title,
      slug: row.slug,
      status: row.status,
      topic: row.topic ? { title: row.topic.title, track: row.topic.track.title } : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      submittedAt: row.submittedAt?.toISOString() ?? null,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      scheduledFor: row.scheduledFor?.toISOString() ?? null,
      proposedTags: row.proposedTags,
      revision: revision
        ? { status: revision.status, updatedAt: revision.updatedAt.toISOString() }
        : null,
      highlightedNote: highlighted ?? null,
      notes,
    };
  });

  return { articles, counts };
}
