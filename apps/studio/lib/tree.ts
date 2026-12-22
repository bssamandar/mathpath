/**
 * The content tree (GET /studio/tree) and the counts the dashboard shows
 * (design canvas, screen "Dashboard"). Everything here is computed from the
 * tree, so the dashboard needs no extra API.
 */
import type { LocalisedText, VersionStatus } from './editor';

export interface TreeTopic {
  id: string;
  slug: string;
  isFree: boolean;
  publishedVersionId: string | null;
  title: LocalisedText;
  latest: { id: string; versionNo: number; status: VersionStatus } | null;
}

export interface Tree {
  tracks: {
    id: string;
    title: LocalisedText;
    courses: {
      id: string;
      title: LocalisedText;
      grade: number | null;
      status: string;
      chapters: { id: string; title: LocalisedText; topics: TreeTopic[] }[];
    }[];
  }[];
}

/** A topic with the names of the course and chapter it sits in. */
export interface PlacedTopic extends TreeTopic {
  course: LocalisedText;
  chapter: LocalisedText;
}

/** Statuses that wait for a person: a reviewer, the author, or whoever publishes. */
export const WAITING: readonly VersionStatus[] = ['in_review', 'changes_requested', 'approved'];

export interface ContentStats {
  topics: number;
  published: number;
  free: number;
  /** Topics with no version at all. */
  empty: number;
  /** Topics by the status of their newest version. */
  byStatus: Record<VersionStatus, number>;
  /** Topics whose newest version waits for someone, in the order of WAITING. */
  queue: PlacedTopic[];
}

export function placedTopics(tree: Tree): PlacedTopic[] {
  return tree.tracks.flatMap((track) =>
    track.courses.flatMap((course) =>
      course.chapters.flatMap((chapter) =>
        chapter.topics.map((topic) => ({ ...topic, course: course.title, chapter: chapter.title })),
      ),
    ),
  );
}

export function contentStats(tree: Tree): ContentStats {
  const topics = placedTopics(tree);
  const byStatus: Record<VersionStatus, number> = {
    draft: 0,
    in_review: 0,
    changes_requested: 0,
    approved: 0,
    published: 0,
    archived: 0,
  };
  for (const topic of topics) if (topic.latest) byStatus[topic.latest.status] += 1;
  const queue = WAITING.flatMap((status) =>
    topics.filter((topic) => topic.latest?.status === status),
  );
  return {
    topics: topics.length,
    published: topics.filter((topic) => topic.publishedVersionId !== null).length,
    free: topics.filter((topic) => topic.isFree).length,
    empty: topics.filter((topic) => topic.latest === null).length,
    byStatus,
    queue,
  };
}

/** Width of a bar, as a whole percentage of the largest value (0 when all are 0). */
export function share(value: number, max: number): number {
  return max > 0 ? Math.round((value / max) * 100) : 0;
}
