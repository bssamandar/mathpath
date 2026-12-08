/**
 * Checking a visual sidecar, with or without the chapter file it belongs to.
 * Every problem names the file, a JSON Pointer, the asset and a code, so the
 * author (or the AI that wrote the file) can fix it without guessing.
 */
import { z } from 'zod';
import { contentHash } from '../documents';
import type { ChapterFile } from '../importer';
import { asset, SLUG, type VisualAsset } from './handoff-v1';
import { expectedFor, semanticProblems } from './semantics';

export interface Issue {
  severity: 'error' | 'warning';
  file: string;
  /** JSON Pointer into the file. */
  pointer: string;
  code: string;
  message: string;
  externalRef?: string;
  topicSlug?: string;
}

/** An asset in the form the database stores, whichever handoff format it came in. */
export interface CanonicalVisual {
  handoffVersion: 1;
  externalRef: string;
  topicSlug: string;
  component: string;
  placement: VisualAsset['placement'];
  mode: VisualAsset['mode'];
  prompt: VisualAsset['prompt'];
  config: Record<string, unknown>;
  expectedAnswer: { value: number; unit?: string } | null;
  questionRef: string | null;
  sceneStartSecond: number | null;
  notes: string | null;
  /** Same input, same hash: the importer's idempotency key. */
  hash: string;
}

export interface SidecarCheck {
  file: string;
  header: { trackSlug: string; courseSlug: string; chapterSlug: string } | null;
  assets: CanonicalVisual[];
  issues: Issue[];
  /** False when no chapter file was given: links to topics and questions were not verified. */
  referencesChecked: boolean;
}

const header = z.looseObject({
  handoffVersion: z.literal(1),
  trackSlug: z.string().regex(SLUG),
  courseSlug: z.string().regex(SLUG),
  chapterSlug: z.string().regex(SLUG),
  assets: z.array(z.unknown()).min(1).max(500),
});

const pointer = (path: readonly PropertyKey[]): string =>
  path.length
    ? `/${path.map((p) => String(p).replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}`
    : '';

export function canonical(a: VisualAsset): CanonicalVisual {
  const body = {
    handoffVersion: 1 as const,
    externalRef: a.externalRef,
    topicSlug: a.topicSlug,
    component: a.component,
    placement: a.placement,
    mode: a.mode,
    prompt: a.prompt,
    config: a.config,
    expectedAnswer: a.expectedAnswer ?? null,
    questionRef: a.questionRef ?? null,
    sceneStartSecond: a.sceneStartSecond ?? null,
    notes: a.notes ?? null,
  };
  return { ...body, hash: contentHash(body) };
}

export function checkSidecar(
  raw: unknown,
  file: string,
  chapter: ChapterFile | null,
): SidecarCheck {
  const issues: Issue[] = [];
  const add = (i: Omit<Issue, 'file'>) => issues.push({ file, ...i });
  const result: SidecarCheck = {
    file,
    header: null,
    assets: [],
    issues,
    referencesChecked: chapter !== null,
  };

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    add({
      severity: 'error',
      pointer: '',
      code: 'NOT_AN_OBJECT',
      message: 'the file must hold one JSON object',
    });
    return result;
  }
  const top = header.safeParse(raw);
  if (!top.success) {
    for (const i of top.error.issues)
      add({ severity: 'error', pointer: pointer(i.path), code: 'SCHEMA', message: i.message });
    return result;
  }
  const extra = Object.keys(raw).filter(
    (k) => !['handoffVersion', 'trackSlug', 'courseSlug', 'chapterSlug', 'assets'].includes(k),
  );
  for (const k of extra)
    add({
      severity: 'error',
      pointer: `/${k}`,
      code: 'UNKNOWN_FIELD',
      message: `unknown field "${k}"`,
    });
  result.header = {
    trackSlug: top.data.trackSlug,
    courseSlug: top.data.courseSlug,
    chapterSlug: top.data.chapterSlug,
  };

  if (chapter) {
    const want = {
      trackSlug: chapter.track.slug,
      courseSlug: chapter.course.slug,
      chapterSlug: chapter.chapter.slug,
    };
    for (const key of Object.keys(want) as (keyof typeof want)[])
      if (top.data[key] !== want[key])
        add({
          severity: 'error',
          pointer: `/${key}`,
          code: 'CHAPTER_MISMATCH',
          message: `the sidecar says "${top.data[key]}" but the chapter file says "${want[key]}"`,
        });
  }

  const topics = new Map(chapter?.topics.map((t) => [t.slug, t]));
  const questionRefs = new Set(
    chapter?.topics.flatMap((t) => t.questions.map((q) => q.externalRef)),
  );
  const seen = new Map<string, number>();

  top.data.assets.forEach((rawAsset, index) => {
    const base = `/assets/${index}`;
    const ref = (rawAsset as { externalRef?: unknown } | null)?.externalRef;
    const named = typeof ref === 'string' ? { externalRef: ref } : {};
    const parsed = asset.safeParse(rawAsset);
    if (!parsed.success) {
      for (const i of parsed.error.issues)
        add({
          severity: 'error',
          pointer: base + pointer(i.path),
          code: i.code === 'unrecognized_keys' ? 'UNKNOWN_FIELD' : 'SCHEMA',
          message: i.message,
          ...named,
        });
      return;
    }
    const a = parsed.data;
    const ctx = { externalRef: a.externalRef, topicSlug: a.topicSlug };
    if (a.externalRef.length < 3 || a.externalRef.length > 80)
      add({
        severity: 'error',
        pointer: `${base}/externalRef`,
        code: 'EXTERNAL_REF_LENGTH',
        message: 'externalRef must be 3 to 80 characters; it is never shortened for you',
        ...ctx,
      });
    if (seen.has(a.externalRef))
      add({
        severity: 'error',
        pointer: `${base}/externalRef`,
        code: 'DUPLICATE_EXTERNAL_REF',
        message: `externalRef is also used by assets/${seen.get(a.externalRef)}`,
        ...ctx,
      });
    seen.set(a.externalRef, index);
    if (questionRefs.has(a.externalRef))
      add({
        severity: 'error',
        pointer: `${base}/externalRef`,
        code: 'REF_NAMESPACE_COLLISION',
        message: 'the same externalRef names a question in the chapter file',
        ...ctx,
      });

    for (const p of semanticProblems(a))
      add({
        severity: p.severity,
        pointer: base + p.path,
        code: p.code,
        message: p.message,
        ...ctx,
      });

    if (chapter) {
      const topic = topics.get(a.topicSlug);
      if (!topic) {
        add({
          severity: 'error',
          pointer: `${base}/topicSlug`,
          code: 'TOPIC_NOT_FOUND',
          message: `the chapter file has no topic "${a.topicSlug}"`,
          ...ctx,
        });
      } else {
        if (a.placement === 'question_visual') {
          const q = topic.questions.find((x) => x.externalRef === a.questionRef);
          if (!q)
            add({
              severity: 'error',
              pointer: `${base}/questionRef`,
              code: 'QUESTION_NOT_FOUND',
              message: `topic "${a.topicSlug}" has no question "${a.questionRef}"`,
              ...ctx,
            });
          else if (Object.keys(q.body.variables ?? {}).length > 0)
            add({
              severity: 'error',
              pointer: `${base}/questionRef`,
              code: 'FIXED_VISUAL_ON_DYNAMIC_QUESTION',
              message:
                'this question changes its numbers, so a fixed picture would not match; handoff format 2 binds a picture to the question numbers',
              ...ctx,
            });
        }
        if (a.placement === 'video_visual') {
          const scenes = (topic.videoScript as { scenes?: { startSecond?: unknown }[] } | undefined)
            ?.scenes;
          if (!Array.isArray(scenes) || !scenes.some((s) => s.startSecond === a.sceneStartSecond))
            add({
              severity: 'error',
              pointer: `${base}/sceneStartSecond`,
              code: 'SCENE_NOT_FOUND',
              message: `topic "${a.topicSlug}" has no video scene starting at ${a.sceneStartSecond}`,
              ...ctx,
            });
        }
      }
    }
    // Recompute once so a failure here shows up as a problem on this asset, not as a crash later.
    if (a.mode === 'answer') {
      try {
        expectedFor(a);
      } catch {
        /* reported by semanticProblems */
      }
    }
    result.assets.push(canonical(a));
  });

  if (!chapter)
    add({
      severity: 'warning',
      pointer: '',
      code: 'REFERENCES_NOT_CHECKED',
      message: 'no chapter file was given: topics, questions and video scenes were not checked',
    });
  return result;
}

export const hasErrors = (issues: readonly Issue[]): boolean =>
  issues.some((i) => i.severity === 'error');
