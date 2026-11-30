import { describe, expect, it } from 'vitest';
import {
  canPublish,
  createBody,
  draftFrom,
  emptyStructureDraft,
  structureProblems,
  suggestSlug,
  updateBody,
} from './structure';

describe('suggestSlug', () => {
  it('turns Uzbek and Russian titles into short names', () => {
    expect(suggestSlug('O‘nli kasrlar')).toBe('onli-kasrlar');
    expect(suggestSlug("G'oyalar va sonlar!")).toBe('goyalar-va-sonlar');
    expect(suggestSlug('5-sinf matematika')).toBe('5-sinf-matematika');
    expect(suggestSlug('Десятичные дроби')).toBe('desyatichnye-drobi');
    expect(suggestSlug('  --  ')).toBe('');
  });

  it('cuts long names without a trailing hyphen', () => {
    const slug = suggestSlug('juda uzun nom '.repeat(10), 40);
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith('-')).toBe(false);
  });
});

describe('structure forms', () => {
  const draft = { ...emptyStructureDraft, titleUz: '6-sinf', slug: 'grade-6', grade: '6' };

  it('needs an Uzbek title, a valid short name and a grade from 1 to 11', () => {
    expect(structureProblems('course', draft, true)).toEqual({});
    expect(structureProblems('course', { ...draft, titleUz: ' ' }, true).titleUz).toBeDefined();
    expect(structureProblems('course', { ...draft, slug: 'Grade 6' }, true).slug).toBeDefined();
    expect(structureProblems('course', { ...draft, grade: '12' }, true).grade).toBeDefined();
    // The short name is fixed after creation, so editing does not check it.
    expect(structureProblems('course', { ...draft, slug: '' }, false)).toEqual({});
    expect(structureProblems('chapter', { ...draft, sort: '-1' }, false).sort).toBeDefined();
  });

  it('builds the request bodies the API expects', () => {
    expect(createBody('course', draft, 't1')).toEqual({
      slug: 'grade-6',
      title: { 'uz-Latn': '6-sinf' },
      trackId: 't1',
      grade: 6,
    });
    expect(createBody('topic', { ...draft, titleRu: 'Тема' }, 'c1')).toEqual({
      slug: 'grade-6',
      title: { 'uz-Latn': '6-sinf', ru: 'Тема' },
      chapterId: 'c1',
    });
    expect(updateBody('chapter', { ...draft, sort: '3', status: 'published' })).toEqual({
      title: { 'uz-Latn': '6-sinf' },
      sort: 3,
      status: 'published',
    });
    expect(updateBody('track', draft)).toEqual({ title: { 'uz-Latn': '6-sinf' } });
  });

  it('fills the edit form from the tree', () => {
    expect(
      draftFrom({ title: { 'uz-Latn': 'Kasrlar' }, slug: 'fractions', status: 'published' }),
    ).toMatchObject({ titleUz: 'Kasrlar', titleRu: '', grade: '', status: 'published' });
  });

  it('lets only reviewers and admins publish', () => {
    expect(canPublish(['author'])).toBe(false);
    expect(canPublish(['reviewer'])).toBe(true);
    expect(canPublish(['author', 'admin'])).toBe(true);
  });
});
