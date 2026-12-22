import { describe, expect, it } from 'vitest';
import { currentTopicId, focusOf, pathNodes, stepProgress } from './path';

const topic = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: id,
  locked: false,
  isFree: false,
  ...extra,
});

describe('learning path', () => {
  it('continues the topic being learned before an untouched one', () => {
    const topics = [
      topic('a', { state: 'mastered' }),
      topic('b', { state: 'not_started' }),
      topic('c', { state: 'learning' }),
    ];
    expect(currentTopicId(topics)).toBe('c');
    expect(currentTopicId(topics.slice(0, 2))).toBe('b');
  });

  it('skips locked, mastered and review topics, and may find nothing', () => {
    const topics = [
      topic('a', { state: 'mastered' }),
      topic('b', { state: 'needs_review' }),
      topic('c', { locked: true }),
    ];
    expect(currentTopicId(topics)).toBeNull();
  });

  it('gives each node a status and a whole-percent mastery', () => {
    const nodes = pathNodes(
      [
        topic('a', { state: 'mastered', mastery: 0.904 }),
        topic('b', { state: 'needs_review' }),
        topic('c'),
        topic('d'),
        topic('e', { locked: true }),
      ],
      'c',
    );
    expect(nodes.map((n) => n.status)).toEqual(['mastered', 'review', 'current', 'open', 'locked']);
    expect(nodes[0]!.mastery).toBe(90);
    expect(nodes[2]!.mastery).toBeNull();
  });

  it('focuses the chapter that holds the current topic', () => {
    const tree = {
      id: 'course',
      title: 'Course',
      chapters: [
        { id: 'ch1', title: 'One', topics: [topic('a', { state: 'mastered' })] },
        { id: 'ch2', title: 'Two', topics: [topic('b')] },
      ],
    };
    expect(focusOf(tree)).toMatchObject({ chapter: { id: 'ch2' }, currentId: 'b' });
    expect(focusOf({ ...tree, chapters: [] })).toBeNull();
  });

  it('counts the first unfinished step', () => {
    const step = (completed: boolean) => ({ index: 0, type: 'practice' as const, completed });
    expect(stepProgress([step(true), step(true), step(false)])).toEqual({ step: 3, total: 3 });
    expect(stepProgress([step(true)])).toEqual({ step: 1, total: 1 });
  });
});
