/**
 * Bulk import of a chapter file: the documented sample goes in as drafts,
 * a second run changes nothing, and bad files are reported before any write.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { newId, type Role } from '@mathpath/db';
import { verifyAuditChain } from '../src/audit/audit.service';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkChapterFile,
  importChapter,
  inventoryChapter,
  refConflicts,
} from '../src/content/importer';
import { QuestionStudioService } from '../src/content/question-studio.service';
import { StructureService } from '../src/content/structure.service';
import { StudioService } from '../src/content/studio.service';
import { createTestApp, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

const sample = () =>
  JSON.parse(
    readFileSync(resolve(__dirname, '../../../docs/guides/examples/sample-chapter.json'), 'utf8'),
  );

async function setup() {
  const userId = newId();
  await t.db.insertInto('users').values({ id: userId, first_name: 'Admin' }).execute();
  await t.db.insertInto('user_roles').values({ user_id: userId, role: 'admin' }).execute();
  const questions = t.app.get(QuestionStudioService);
  return {
    actor: { userId, roles: ['admin'] as Role[] },
    services: {
      db: t.db,
      structure: t.app.get(StructureService),
      studio: t.app.get(StudioService),
      questions,
    },
    questions,
  };
}

describe('content import', () => {
  it('accepts the documented sample', async () => {
    const { questions } = await setup();
    const { file, problems } = checkChapterFile(sample(), questions);
    expect(problems).toEqual([]);
    expect(file?.topics).toHaveLength(1);
  });

  it('imports drafts: reading text and no video step, questions unpublished', async () => {
    const { actor, services, questions } = await setup();
    const { file } = checkChapterFile(sample(), questions);
    const report = await importChapter(services, actor, file!, { publishQuestions: false });
    expect(report.problems).toEqual([]);
    expect(report.created).toEqual({ tracks: 1, courses: 1, chapters: 1, topics: 1, questions: 2 });
    expect(report.needVideo).toEqual(['adding-like-fractions']);

    const topic = await t.db.selectFrom('topics').selectAll().executeTakeFirstOrThrow();
    expect(topic.is_free).toBe(true);
    expect(topic.published_version_id).toBeNull();
    const version = await t.db.selectFrom('topic_versions').selectAll().executeTakeFirstOrThrow();
    expect(version.status).toBe('draft');
    expect((version.steps as { type: string }[]).map((s) => s.type)).toEqual([
      'text',
      'activity',
      'practice',
      'mastery_test',
    ]);
    const templates = await t.db.selectFrom('question_templates').selectAll().execute();
    expect(templates.every((q) => q.published_version_id === null)).toBe(true);
  });

  it('is repeatable: a second run adds nothing', async () => {
    const { actor, services, questions } = await setup();
    const { file } = checkChapterFile(sample(), questions);
    await importChapter(services, actor, file!, { publishQuestions: false });
    const again = await importChapter(services, actor, file!, { publishQuestions: false });
    expect(again.created).toEqual({ tracks: 0, courses: 0, chapters: 0, topics: 0, questions: 0 });
    expect(again.problems).toEqual([]);
    expect(await t.db.selectFrom('question_templates').select('id').execute()).toHaveLength(2);
    expect(await t.db.selectFrom('topic_versions').select('id').execute()).toHaveLength(1);
  });

  it('is a no-op when nothing changed: no draft rewritten, no audit entry (QA importer)', async () => {
    const { actor, services, questions } = await setup();
    const { file } = checkChapterFile(sample(), questions);
    await importChapter(services, actor, file!, { publishQuestions: false });
    const snapshot = async () => ({
      versions: await t.db
        .selectFrom('topic_versions')
        .select(['id', 'version_no', 'status', 'updated_at', 'steps', 'title'])
        .execute(),
      audit: await t.db.selectFrom('audit_log').select(['id']).execute(),
      templates: await t.db.selectFrom('question_template_versions').select(['id']).execute(),
    });
    const before = await snapshot();
    const again = await importChapter(services, actor, file!, { publishQuestions: false });
    expect(again.lessonsSaved).toEqual([]);
    expect(again.lessonsUnchanged).toEqual(['adding-like-fractions']);
    expect(await snapshot()).toEqual(before);
    expect(await verifyAuditChain(t.db)).toMatchObject({ ok: true });

    // a real change is still written, once, with its audit entry
    const changed = sample();
    changed.topics[0].summary = { 'uz-Latn': 'Yangi qisqa mazmun', ru: 'Новое краткое описание' };
    const next = checkChapterFile(changed, questions).file!;
    const third = await importChapter(services, actor, next, { publishQuestions: false });
    expect(third.lessonsSaved).toEqual(['adding-like-fractions']);
    const after = await snapshot();
    expect(after.audit.length).toBe(before.audit.length + 1);
    expect(after.versions[0]!.id).toBe(before.versions[0]!.id);
    expect(await verifyAuditChain(t.db)).toMatchObject({ ok: true });
  });

  it('finds renamed question refs read-only, before old and new would coexist', async () => {
    const { actor, services, questions } = await setup();
    const { file } = checkChapterFile(sample(), questions);
    await importChapter(services, actor, file!, { publishQuestions: false });
    expect(refConflicts(await inventoryChapter(t.db, file!))).toEqual([]);
    const renamed = sample();
    for (const q of renamed.topics[0].questions)
      q.externalRef = q.externalRef.replace(/-(\d+)$/, '-full-$1');
    const next = checkChapterFile(renamed, questions).file!;
    const before = await t.db.selectFrom('audit_log').select('id').execute();
    const inventory = await inventoryChapter(t.db, next);
    expect(inventory[0]).toMatchObject({
      topic: 'adding-like-fractions',
      existing: 2,
      stale: ['g5-frac-add-like-001', 'g5-frac-add-like-002'],
      added: ['g5-frac-add-like-full-001', 'g5-frac-add-like-full-002'],
      likelyRenames: [
        { old: 'g5-frac-add-like-001', new: 'g5-frac-add-like-full-001' },
        { old: 'g5-frac-add-like-002', new: 'g5-frac-add-like-full-002' },
      ],
    });
    expect(refConflicts(inventory).map((x) => x.topic)).toEqual(['adding-like-fractions']);
    // reading wrote nothing
    expect(await t.db.selectFrom('audit_log').select('id').execute()).toEqual(before);
  });

  it('publishes question templates only when asked', async () => {
    const { actor, services, questions } = await setup();
    const { file } = checkChapterFile(sample(), questions);
    const report = await importChapter(services, actor, file!, { publishQuestions: true });
    expect(report.published).toBe(2);
    const topic = await t.db.selectFrom('topics').selectAll().executeTakeFirstOrThrow();
    expect(topic.published_version_id).toBeNull();
    const live = await t.db
      .selectFrom('question_templates')
      .select('published_version_id')
      .execute();
    expect(live.every((q) => q.published_version_id !== null)).toBe(true);
  });

  it('leaves a topic with a live version alone', async () => {
    const { actor, services, questions } = await setup();
    const { file } = checkChapterFile(sample(), questions);
    await importChapter(services, actor, file!, { publishQuestions: false });
    await t.db.updateTable('topic_versions').set({ status: 'published' }).execute();
    const again = await importChapter(services, actor, file!, { publishQuestions: false });
    expect(again.lessonsSaved).toEqual([]);
    expect(again.skipped[0]).toMatch(/adding-like-fractions/);
  });

  it('reports a broken template and a missing translation before writing', async () => {
    const { questions } = await setup();
    const bad = sample();
    bad.topics[0].questions[0].body.answer.expr = 'sqrt(a)';
    delete bad.topics[0].questions[1].body.stem.ru;
    const { problems } = checkChapterFile(bad, questions);
    expect(problems.some((p) => p.includes('g5-frac-add-like-001'))).toBe(true);
    expect(problems.some((p) => p.includes('g5-frac-add-like-002') && p.includes('ru'))).toBe(true);
  });

  it('rejects unknown fields and too many steps', async () => {
    const { questions } = await setup();
    const bad = sample();
    bad.surprise = true;
    expect(checkChapterFile(bad, questions).file).toBeNull();
    const long = sample();
    long.topics[0].steps = Array.from({ length: 10 }, () => ({ type: 'review' }));
    expect(checkChapterFile(long, questions).problems.join()).toMatch(/at most 10/);
  });
});
