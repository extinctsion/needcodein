import type { PrismaClient } from "@needcode/db";
import { routes } from "@/lib/routes";

// Learning-track progress: signed-in readers mark topics complete. Stored in `TrackProgress`, so
// it follows them across devices. Per-user, so never cached. See docs/tracks.md#progress.

export type TrackProgressSummary = {
  title: string;
  href: string;
  done: number;
  total: number;
};

/** Marks a topic complete (or not). Idempotent. False when the topic doesn't exist or is hidden. */
export async function setTopicComplete(
  db: PrismaClient,
  userId: string,
  topicId: string,
  done: boolean,
): Promise<boolean> {
  const topic = await db.topic.findFirst({
    where: { id: topicId, track: { publishedAt: { not: null } } },
    select: { id: true },
  });
  if (!topic) return false;
  if (done) {
    await db.trackProgress.upsert({
      where: { userId_topicId: { userId, topicId } },
      create: { userId, topicId },
      update: {},
    });
  } else {
    await db.trackProgress.deleteMany({ where: { userId, topicId } });
  }
  return true;
}

export async function isTopicComplete(db: PrismaClient, userId: string, topicId: string) {
  const row = await db.trackProgress.findUnique({
    where: { userId_topicId: { userId, topicId } },
    select: { topicId: true },
  });
  return !!row;
}

/** Topics done out of all topics, per track. `trackId` narrows it to one track. */
export async function trackProgress(
  db: PrismaClient,
  userId: string,
  trackId?: string,
): Promise<TrackProgressSummary[]> {
  const tracks = await db.track.findMany({
    where: { publishedAt: { not: null }, ...(trackId ? { id: trackId } : {}) },
    orderBy: { position: "asc" },
    select: {
      slug: true,
      title: true,
      _count: { select: { topics: true } },
      topics: { where: { progress: { some: { userId } } }, select: { id: true } },
    },
  });
  return tracks
    .filter((t) => t._count.topics > 0)
    .map((t) => ({
      title: t.title,
      href: routes.track(t.slug),
      done: t.topics.length,
      total: t._count.topics,
    }));
}
