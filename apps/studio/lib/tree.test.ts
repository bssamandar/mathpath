import { describe, expect, it } from 'vitest';
import type { VersionStatus } from './editor';
import { contentStats, share, type Tree, type TreeTopic } from './tree';

const topic = (id: string, status: VersionStatus | null, extra: Partial<TreeTopic> = {}) => ({
  id,
  slug: id,
  isFree: false,
  publishedVersionId: null,
  title: { 'uz-Latn': id },
  latest: status ? { id: `${id}-v`, versionNo: 1, status } : null,
  ...extra,
});

const tree = (topics: TreeTopic[]): Tree => ({
  tracks: [
    {
      id: 't',
      title: { 'uz-Latn': 'Track' },
      courses: [
        {
          id: 'c',
          title: { 'uz-Latn': 'Course' },
          grade: 5,
          status: 'published',
          chapters: [{ id: 'ch', title: { 'uz-Latn': 'Chapter' }, topics }],
        },
      ],
    },
  ],
});

describe('content stats', () => {
  it('counts topics by their newest version and lists what waits for someone', () => {
    const stats = contentStats(
      tree([
        topic('a', 'published', { publishedVersionId: 'a-v', isFree: true }),
        topic('b', 'approved', { publishedVersionId: 'b-old' }),
        topic('c', 'changes_requested'),
        topic('d', 'in_review'),
        topic('e', 'draft'),
        topic('f', null),
      ]),
    );
    expect(stats).toMatchObject({ topics: 6, published: 2, free: 1, empty: 1 });
    expect(stats.byStatus).toMatchObject({ published: 1, approved: 1, draft: 1, in_review: 1 });
    // Review first, then the author's turn, then publishing.
    expect(stats.queue.map((t) => t.id)).toEqual(['d', 'c', 'b']);
    expect(stats.queue[0]!.chapter).toEqual({ 'uz-Latn': 'Chapter' });
  });

  it('works on an empty tree', () => {
    expect(contentStats({ tracks: [] })).toMatchObject({ topics: 0, queue: [] });
  });

  it('sizes bars against the largest value', () => {
    expect(share(3, 4)).toBe(75);
    expect(share(0, 0)).toBe(0);
  });
});
