/**
 * Building the catalogue in the studio (tracks, courses, chapters, topics):
 * short-name suggestions, form checks and request bodies. The API checks the
 * same rules (apps/api/src/content/structure.service.ts).
 */
import type { LocalisedText } from './editor';

export type StructureLevel = 'track' | 'course' | 'chapter' | 'topic';
export type CatalogueStatus = 'draft' | 'published' | 'archived';
export const CATALOGUE_STATUSES: readonly CatalogueStatus[] = ['draft', 'published', 'archived'];

/** What the create and edit forms hold, as typed. */
export interface StructureDraft {
  titleUz: string;
  titleRu: string;
  slug: string;
  /** Courses only; empty means "no grade" (an exam-prep course). */
  grade: string;
  sort: string;
  status: CatalogueStatus;
}

export const emptyStructureDraft: StructureDraft = {
  titleUz: '',
  titleRu: '',
  slug: '',
  grade: '',
  sort: '',
  status: 'draft',
};

const CYRILLIC: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  ў: 'o',
  қ: 'q',
  ғ: 'g',
  ҳ: 'h',
};

/**
 * A short name for links, from the title: "O‘nli kasrlar" → "onli-kasrlar".
 * Uzbek apostrophes are dropped, Cyrillic is transliterated, the rest becomes "-".
 */
export function suggestSlug(title: string, max = 60): string {
  const latin = [...title.toLowerCase()].map((ch) => CYRILLIC[ch] ?? ch).join('');
  return latin
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‘’ʻʼ'`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

export function slugMax(level: StructureLevel): number {
  return level === 'track' ? 40 : 60;
}

/** Problems that stop the save, in Uzbek. */
export function structureProblems(
  level: StructureLevel,
  draft: StructureDraft,
  creating: boolean,
): { titleUz?: string; slug?: string; grade?: string; sort?: string } {
  const out: { titleUz?: string; slug?: string; grade?: string; sort?: string } = {};
  if (!draft.titleUz.trim()) out.titleUz = 'O‘zbekcha nomini yozing.';
  if (creating) {
    const max = slugMax(level);
    if (!new RegExp(`^[a-z0-9-]{2,${max}}$`).test(draft.slug)) {
      out.slug = `2–${max} ta belgi: kichik lotin harflari, raqamlar va "-".`;
    }
  }
  if (level === 'course' && draft.grade.trim()) {
    const grade = Number(draft.grade);
    if (!Number.isInteger(grade) || grade < 1 || grade > 11) out.grade = 'Sinf 1 dan 11 gacha.';
  }
  if (!creating && draft.sort.trim()) {
    const sort = Number(draft.sort);
    if (!Number.isInteger(sort) || sort < 0 || sort > 32_767) out.sort = 'Butun son, 0 yoki katta.';
  }
  return out;
}

function titleOf(draft: StructureDraft): LocalisedText {
  return {
    'uz-Latn': draft.titleUz.trim(),
    ...(draft.titleRu.trim() ? { ru: draft.titleRu.trim() } : {}),
  };
}

const gradeOf = (draft: StructureDraft) => (draft.grade.trim() ? Number(draft.grade) : null);

/** POST body; `parentId` is the track, course or chapter the new item goes under. */
export function createBody(
  level: StructureLevel,
  draft: StructureDraft,
  parentId: string | null,
): Record<string, unknown> {
  const base = { slug: draft.slug, title: titleOf(draft) };
  switch (level) {
    case 'track':
      return base;
    case 'course':
      return { ...base, trackId: parentId, grade: gradeOf(draft) };
    case 'chapter':
      return { ...base, courseId: parentId };
    case 'topic':
      return { ...base, chapterId: parentId };
  }
}

/** PATCH body for a track, course or chapter. */
export function updateBody(level: StructureLevel, draft: StructureDraft): Record<string, unknown> {
  const body: Record<string, unknown> = { title: titleOf(draft) };
  if (draft.sort.trim()) body.sort = Number(draft.sort);
  if (level === 'course') body.grade = gradeOf(draft);
  if (level === 'course' || level === 'chapter') body.status = draft.status;
  return body;
}

/** The edit form, filled from the tree. */
export function draftFrom(node: {
  title: LocalisedText;
  slug: string;
  grade?: number | null;
  status?: string;
}): StructureDraft {
  return {
    titleUz: node.title['uz-Latn'] ?? '',
    titleRu: node.title.ru ?? '',
    slug: node.slug,
    grade: node.grade === null || node.grade === undefined ? '' : String(node.grade),
    sort: '',
    status: (CATALOGUE_STATUSES as readonly string[]).includes(node.status ?? '')
      ? (node.status as CatalogueStatus)
      : 'draft',
  };
}

/** Reviewers and admins publish, rename and manage tracks; authors only create. */
export function canPublish(roles: readonly string[]): boolean {
  return roles.includes('admin') || roles.includes('reviewer');
}
