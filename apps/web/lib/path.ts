/**
 * The learning path on the student home and the course page (design canvas,
 * screen "Path"): each topic becomes a node, and one of them is "you are here".
 */
import type { CourseTree, LessonStep, TopicState } from './lesson';

export type NodeStatus = 'mastered' | 'review' | 'current' | 'open' | 'locked';

export interface PathNode {
  id: string;
  title: string;
  status: NodeStatus;
  /** Mastery as a whole percentage, when the server sent one. */
  mastery: number | null;
}

interface TopicLike {
  id: string;
  title: string;
  locked: boolean;
  state?: TopicState;
  mastery?: number | null;
}

/**
 * The topic to continue: the first one being learned, otherwise the first
 * open topic not yet mastered. Null when there is nothing left to learn.
 */
export function currentTopicId(topics: readonly TopicLike[]): string | null {
  const open = topics.filter((topic) => !topic.locked);
  const learning = open.find((topic) => topic.state === 'learning');
  if (learning) return learning.id;
  const next = open.find((topic) => topic.state !== 'mastered' && topic.state !== 'needs_review');
  return next?.id ?? null;
}

/** The nodes of one chapter, in order. */
export function pathNodes(topics: readonly TopicLike[], currentId: string | null): PathNode[] {
  return topics.map((topic) => ({
    id: topic.id,
    title: topic.title,
    mastery: typeof topic.mastery === 'number' ? Math.round(topic.mastery * 100) : null,
    status: topic.locked
      ? 'locked'
      : topic.id === currentId
        ? 'current'
        : topic.state === 'mastered'
          ? 'mastered'
          : topic.state === 'needs_review'
            ? 'review'
            : 'open',
  }));
}

/** The chapter holding the topic to continue (or the first chapter), and that topic. */
export function focusOf(tree: CourseTree): {
  chapter: CourseTree['chapters'][number];
  currentId: string | null;
} | null {
  const all = tree.chapters.flatMap((chapter) => chapter.topics);
  const currentId = currentTopicId(all);
  const chapter =
    tree.chapters.find((c) => c.topics.some((topic) => topic.id === currentId)) ?? tree.chapters[0];
  return chapter ? { chapter, currentId } : null;
}

/** The step to show as "step n of total": the first one not completed. */
export function stepProgress(steps: readonly LessonStep[]): { step: number; total: number } {
  const done = steps.filter((step) => step.completed).length;
  return { step: Math.min(done + 1, steps.length), total: steps.length };
}
