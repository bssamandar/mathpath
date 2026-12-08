/**
 * Bulk import of one chapter of content from a JSON file (docs/guides/content-import.md).
 *
 * The file is what an AI author produces from a textbook (see the content
 * prompt): the shelves (track, course, chapter), and per topic its lesson
 * steps, reading text and question templates. The importer goes through the
 * same services as the studio, so every rule (four-eyes, audit, template
 * sampling) applies, and it only ever adds drafts:
 * - existing track, course, chapter and topic (matched by slug) are reused;
 * - a topic whose newest version is still a draft is overwritten; a topic with a
 *   live version is left alone (edit it in the studio);
 * - a question template whose `externalRef` exists in the topic is skipped.
 * Nothing becomes visible to learners unless `publishQuestions` is set, and
 * then only question templates are published. Lessons need a video first.
 */
import type { Database, LocalisedText, Role } from '@mathpath/db';
import type { Kysely } from 'kysely';
import { z } from 'zod';
import { localisedText, lessonStep, type LessonStep } from './documents';
import { questionTemplateInput, type QuestionStudioService } from './question-studio.service';
import {
  chapterInput,
  courseInput,
  type StructureService,
  topicInput,
  trackInput,
} from './structure.service';
import type { StudioActor, StudioService } from './studio.service';

const slugField = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{2,60}$/);

/** A video the author has no upload for yet: `mediaId` stays null until Studio. */
const placeholderVideo = z
  .object({ type: z.literal('video'), mediaId: z.null(), required: z.boolean().optional() })
  .strict();
const importStep = z.union([placeholderVideo, lessonStep]);

const importQuestion = questionTemplateInput
  .extend({
    topicSlug: slugField.optional(),
    /** Kept for the author's own notes; the engine picks by difficulty, not by role. */
    role: z.enum(['practice', 'mastery', 'review']).optional(),
    externalRef: z.string().trim().min(3).max(64),
  })
  .strict();

const importTopic = z
  .object({
    slug: slugField,
    title: topicInput.shape.title,
    isFree: z.boolean().default(false),
    summary: localisedText.default({}),
    /** Reading text, stored as a `text` step. */
    explanation: localisedText.default({}),
    /** Script for whoever records the video; not stored in the database. */
    videoScript: z.unknown().optional(),
    steps: z.array(importStep).max(10).default([]),
    questions: z.array(importQuestion).max(200).default([]),
    notes: z.string().max(4000).optional(),
  })
  .strict();

export const chapterFile = z
  .object({
    schemaVersion: z.literal(1),
    track: trackInput,
    course: courseInput.omit({ trackId: true }),
    chapter: chapterInput.omit({ courseId: true }),
    topics: z.array(importTopic).min(1).max(60),
  })
  .strict();
export type ChapterFile = z.infer<typeof chapterFile>;

export interface ImportOptions {
  /** Submit, approve and publish the question templates that pass (admin only). */
  publishQuestions: boolean;
}

export interface ImportReport {
  created: { tracks: number; courses: number; chapters: number; topics: number; questions: number };
  /** Topics whose lesson draft was written. */
  lessonsSaved: string[];
  /** Topics whose draft already held exactly this lesson: nothing written, no audit entry. */
  lessonsUnchanged: string[];
  /** Topics left as they were, with the reason. */
  skipped: string[];
  /** Topics that still need a video uploaded in Studio. */
  needVideo: string[];
  published: number;
  /** Things that stopped part of the file; the rest was still imported. */
  problems: string[];
}

export type Problem = { field: string; message: string };

/** Everything wrong with the file that can be found without a database. */
export function checkChapterFile(
  raw: unknown,
  questions: Pick<QuestionStudioService, 'preview'>,
): { file: ChapterFile | null; problems: string[] } {
  const parsed = chapterFile.safeParse(raw);
  if (!parsed.success) {
    return {
      file: null,
      problems: parsed.error.issues.map((i) => `${i.path.join('/') || 'file'}: ${i.message}`),
    };
  }
  const file = parsed.data;
  const problems: string[] = [];
  const slugs = new Set<string>();
  const refs = new Set<string>();
  for (const topic of file.topics) {
    if (slugs.has(topic.slug)) problems.push(`${topic.slug}: used for two topics`);
    slugs.add(topic.slug);
    const total = lessonSteps(topic).steps.length;
    if (total > 10)
      problems.push(`${topic.slug}: ${total} steps with the reading text, at most 10`);
    for (const missing of missingLocales(topic.title)) {
      problems.push(`${topic.slug}: title lacks ${missing}`);
    }
    for (const q of topic.questions) {
      const where = `${topic.slug}/${q.externalRef}`;
      if (refs.has(q.externalRef)) problems.push(`${where}: externalRef used twice in the file`);
      refs.add(q.externalRef);
      if (q.topicSlug && q.topicSlug !== topic.slug) {
        problems.push(`${where}: topicSlug ${q.topicSlug} is not the topic it sits in`);
      }
      const result = questions.preview(q.type, q.body, 20);
      for (const w of result.warnings) problems.push(`${where}: ${w.field}: ${w.message}`);
      if (result.warnings.length === 0 && result.samples.length === 0) {
        problems.push(`${where}: generated no items`);
      }
    }
  }
  return { file, problems };
}

const missingLocales = (text: LocalisedText): string[] =>
  ['uz-Latn', 'ru'].filter((l) => !text[l as keyof LocalisedText]?.trim());

/**
 * The steps stored for a topic: placeholder videos dropped (the video is
 * added in Studio after the upload) and the reading text placed after the
 * video, or first when there is none.
 */
export function lessonSteps(topic: z.infer<typeof importTopic>): {
  steps: LessonStep[];
  needsVideo: boolean;
} {
  const kept: LessonStep[] = [];
  let needsVideo = false;
  for (const step of topic.steps) {
    if (step.type === 'video' && step.mediaId === null) needsVideo = true;
    else kept.push(step as LessonStep);
  }
  const hasText = Object.values(topic.explanation).some((t) => t?.trim());
  if (hasText) {
    const at = kept[0]?.type === 'video' ? 1 : 0;
    kept.splice(at, 0, { type: 'text', body: topic.explanation });
  }
  return { steps: kept, needsVideo };
}

interface Services {
  db: Kysely<Database>;
  structure: StructureService;
  studio: StudioService;
  questions: QuestionStudioService;
}

/** Imports one chapter file; `actor` needs `content:publish` (an admin). */
export async function importChapter(
  services: Services,
  actor: StudioActor,
  file: ChapterFile,
  options: ImportOptions,
): Promise<ImportReport> {
  const { db, structure, studio, questions } = services;
  const report: ImportReport = {
    created: { tracks: 0, courses: 0, chapters: 0, topics: 0, questions: 0 },
    lessonsSaved: [],
    lessonsUnchanged: [],
    skipped: [],
    needVideo: [],
    published: 0,
    problems: [],
  };

  let trackId = (
    await db
      .selectFrom('tracks')
      .select('id')
      .where('slug', '=', file.track.slug)
      .executeTakeFirst()
  )?.id;
  if (!trackId) {
    trackId = (await structure.createTrack(actor, file.track)).id;
    report.created.tracks++;
  }

  let courseId = (
    await db
      .selectFrom('courses')
      .select('id')
      .where('track_id', '=', trackId)
      .where('slug', '=', file.course.slug)
      .executeTakeFirst()
  )?.id;
  if (!courseId) {
    courseId = (await structure.createCourse(actor, { ...file.course, trackId })).id;
    report.created.courses++;
  }

  let chapterId = (
    await db
      .selectFrom('chapters')
      .select('id')
      .where('course_id', '=', courseId)
      .where('slug', '=', file.chapter.slug)
      .executeTakeFirst()
  )?.id;
  if (!chapterId) {
    chapterId = (await structure.createChapter(actor, { ...file.chapter, courseId })).id;
    report.created.chapters++;
  }

  for (const topic of file.topics) {
    try {
      await importTopicInto(chapterId, topic);
    } catch (error) {
      report.problems.push(`${topic.slug}: ${describe(error)}`);
    }
  }
  return report;

  async function importTopicInto(chapter: string, topic: z.infer<typeof importTopic>) {
    let topicId = (
      await db
        .selectFrom('topics')
        .select('id')
        .where('chapter_id', '=', chapter)
        .where('slug', '=', topic.slug)
        .executeTakeFirst()
    )?.id;
    const isNew = !topicId;
    if (!topicId) {
      topicId = (
        await structure.createTopic(
          actor,
          { chapterId: chapter, slug: topic.slug, title: topic.title },
          (trx, id, title) => studio.firstDraft(trx, actor, id, title),
        )
      ).id;
      report.created.topics++;
      if (topic.isFree) await structure.updateTopic(actor, topicId, { isFree: true });
    }

    const { steps, needsVideo } = lessonSteps(topic);
    if (needsVideo) report.needVideo.push(topic.slug);
    const latest = await db
      .selectFrom('topic_versions')
      .select(['id', 'status'])
      .where('topic_id', '=', topicId)
      .orderBy('version_no', 'desc')
      .executeTakeFirst();
    if (latest && ['draft', 'changes_requested'].includes(latest.status)) {
      const current = await studio.getVersion(latest.id);
      const lesson = { title: topic.title, summary: topic.summary, steps, questionPool: {} };
      // Importing the same file again is a no-op: an identical draft is not rewritten,
      // so it keeps its etag and updated_at and the audit log gets no empty entry.
      if (sameLesson(current, lesson)) {
        report.lessonsUnchanged.push(topic.slug);
      } else {
        await studio.saveDraft(actor, latest.id, current.etag, lesson);
        report.lessonsSaved.push(topic.slug);
      }
    } else if (!isNew) {
      report.skipped.push(`${topic.slug}: has a version past draft, edit it in Studio`);
    }

    for (const question of topic.questions) {
      await addQuestion(topicId, topic.slug, question);
    }
  }

  async function addQuestion(
    topicId: string,
    topicSlug: string,
    question: z.infer<typeof importQuestion>,
  ) {
    const exists = await db
      .selectFrom('question_templates')
      .select('id')
      .where('topic_id', '=', topicId)
      .where('external_ref', '=', question.externalRef)
      .executeTakeFirst();
    if (exists) return;
    const input = {
      type: question.type,
      difficulty: question.difficulty,
      skills: question.skills,
      externalRef: question.externalRef,
      body: question.body,
    };
    try {
      const version = await questions.createTemplate(actor, topicId, input);
      report.created.questions++;
      if (!options.publishQuestions) return;
      await questions.submit(actor, version.id);
      await questions.review(actor, version.id, 'approved', []);
      await questions.publish(actor, version.id);
      report.published++;
    } catch (error) {
      report.problems.push(`${topicSlug}/${question.externalRef}: ${describe(error)}`);
    }
  }
}

function describe(error: unknown): string {
  const body = (error as { getResponse?: () => unknown }).getResponse?.();
  if (body && typeof body === 'object') {
    const { code, errors } = body as { code?: string; errors?: Problem[] };
    const detail = errors?.map((e) => `${e.field}: ${e.message}`).join('; ');
    return [code, detail].filter(Boolean).join(' ');
  }
  return error instanceof Error ? error.message : String(error);
}

/** Role check shared by the command line: only these may import. */
export const IMPORT_ROLES: readonly Role[] = ['admin'];

/** JSON with object keys sorted and undefined dropped, so stored jsonb and a fresh object compare. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>)
            .filter(([, x]) => x !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        )
      : v,
  );
}

function sameLesson(
  current: { title: unknown; summary: unknown; steps: unknown; questionPool: unknown },
  next: { title: unknown; summary: unknown; steps: unknown; questionPool: unknown },
): boolean {
  const pick = (v: typeof current) => ({
    title: v.title,
    summary: v.summary ?? null,
    steps: v.steps,
    questionPool: v.questionPool ?? {},
  });
  return canonicalJson(pick(current)) === canonicalJson(pick(next));
}

export interface TopicRefInventory {
  topic: string;
  /** Questions already in the database for this topic. */
  existing: number;
  /** In the database but not in the file (retired, or renamed in the file). */
  stale: string[];
  /** In the file but not in the database (new, or a new name for a stale one). */
  added: string[];
  /** Stale and added refs that differ only before the same trailing number: likely renames. */
  likelyRenames: { old: string; new: string }[];
}

/**
 * A read-only comparison of the question refs in a chapter file with those
 * already stored for its topics. When a topic has both stale and added refs,
 * importing would leave old and new copies side by side in the question pool,
 * so the CLI stops unless told the change is intended (docs: database
 * migration plan for renamed refs).
 */
export async function inventoryChapter(
  db: Kysely<Database>,
  file: ChapterFile,
): Promise<TopicRefInventory[]> {
  const out: TopicRefInventory[] = [];
  for (const topic of file.topics) {
    const rows = await db
      .selectFrom('question_templates as q')
      .innerJoin('topics as t', 't.id', 'q.topic_id')
      .innerJoin('chapters as c', 'c.id', 't.chapter_id')
      .select('q.external_ref')
      .where('t.slug', '=', topic.slug)
      .where('c.slug', '=', file.chapter.slug)
      .execute();
    const stored = new Set(rows.map((r) => r.external_ref).filter((r): r is string => !!r));
    const inFile = new Set(topic.questions.map((q) => q.externalRef));
    const stale = [...stored].filter((r) => !inFile.has(r)).sort();
    const added = [...inFile].filter((r) => !stored.has(r)).sort();
    const tail = (r: string) => /(\d+)$/.exec(r)?.[1];
    const likelyRenames: { old: string; new: string }[] = [];
    for (const old of stale) {
      const n = tail(old);
      const matches = added.filter((a) => n !== undefined && tail(a) === n);
      if (matches.length === 1) likelyRenames.push({ old, new: matches[0]! });
    }
    out.push({ topic: topic.slug, existing: stored.size, stale, added, likelyRenames });
  }
  return out;
}

/** Topics where old and new refs would coexist after an import. */
export const refConflicts = (inventory: TopicRefInventory[]) =>
  inventory.filter((t) => t.stale.length > 0 && t.added.length > 0);
