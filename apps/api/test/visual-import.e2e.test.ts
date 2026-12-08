/** Importing visual sidecars into the database: drafts, revisions, safety nets. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { newId, type Role } from '@mathpath/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuditService, verifyAuditChain } from '../src/audit/audit.service';
import { checkChapterFile, importChapter } from '../src/content/importer';
import { QuestionStudioService } from '../src/content/question-studio.service';
import { StructureService } from '../src/content/structure.service';
import { StudioService } from '../src/content/studio.service';
import { checkSidecar, type SidecarCheck } from '../src/content/visual/check';
import { applyVisualImport, planVisualImport } from '../src/content/visual/import';
import { createTestApp, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

const read = (name: string) =>
  JSON.parse(readFileSync(resolve(__dirname, '../../../docs/guides/examples', name), 'utf8'));
const bi = (a: string, b = a) => ({ 'uz-Latn': a, ru: b });

function sidecar(assets: object[]) {
  return {
    handoffVersion: 1,
    trackSlug: 'school-maths',
    courseSlug: 'grade-5',
    chapterSlug: 'ordinary-fractions',
    assets,
  };
}
const fractionOp = (extra: object = {}) => ({
  externalRef: 'g5-add-like-visual-001',
  topicSlug: 'adding-like-fractions',
  component: 'fraction_operation',
  placement: 'topic_activity',
  prompt: bi('Qo‘shing.', 'Сложите.'),
  mode: 'answer',
  config: { a: 1, b: 4, c: 1, d: 2, operation: 'add' },
  expectedAnswer: { value: 0.75 },
  ...extra,
});

async function setup() {
  const userId = newId();
  await t.db.insertInto('users').values({ id: userId, first_name: 'Admin' }).execute();
  await t.db.insertInto('user_roles').values({ user_id: userId, role: 'admin' }).execute();
  const questions = t.app.get(QuestionStudioService);
  const services = {
    db: t.db,
    structure: t.app.get(StructureService),
    studio: t.app.get(StudioService),
    questions,
  };
  const actor = { userId, roles: ['admin'] as Role[] };
  const { file } = checkChapterFile(read('sample-chapter.json'), questions);
  const audit = t.app.get(AuditService);
  const chapter = async () => importChapter(services, actor, file!, { publishQuestions: false });
  const run = async (check: SidecarCheck) => {
    const plan = await planVisualImport(t.db, check);
    return { plan, done: await applyVisualImport(t.db, audit, actor, check, plan) };
  };
  return { chapter, run, file: file!, actor, audit };
}

const revisions = () =>
  t.db.selectFrom('visual_asset_revisions').selectAll().orderBy('revision_no').execute();

describe('visual import', () => {
  it('checks references against the chapter file', async () => {
    const { file } = await setup();
    const ok = checkSidecar(sidecar([fractionOp()]), 's.json', file);
    expect(ok.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(ok.referencesChecked).toBe(true);

    const bad = checkSidecar(
      sidecar([
        fractionOp({ topicSlug: 'no-such-topic' }),
        fractionOp({
          externalRef: 'g5-question-visual-1',
          placement: 'question_visual',
          mode: 'display',
          questionRef: 'g5-frac-add-like-001',
          expectedAnswer: undefined,
        }),
        fractionOp({
          externalRef: 'g5-question-visual-2',
          placement: 'question_visual',
          mode: 'display',
          questionRef: 'missing-question',
          expectedAnswer: undefined,
        }),
        fractionOp({
          externalRef: 'g5-scene-visual-1',
          placement: 'video_visual',
          mode: 'display',
          sceneStartSecond: 7,
          expectedAnswer: undefined,
        }),
        fractionOp({ externalRef: 'g5-frac-add-like-002' }),
      ]),
      's.json',
      file,
    );
    const found = bad.issues.map((i) => i.code);
    expect(found).toContain('TOPIC_NOT_FOUND');
    expect(found).toContain('FIXED_VISUAL_ON_DYNAMIC_QUESTION');
    expect(found).toContain('QUESTION_NOT_FOUND');
    expect(found).toContain('SCENE_NOT_FOUND');
    expect(found).toContain('REF_NAMESPACE_COLLISION');
    const wrong = checkSidecar(
      { ...sidecar([fractionOp()]), courseSlug: 'grade-6' },
      's.json',
      file,
    );
    expect(wrong.issues.map((i) => i.code)).toContain('CHAPTER_MISMATCH');
  });

  it('finds a video scene that exists', async () => {
    const { file } = await setup();
    const withScript = structuredClone(file);
    const scene = (withScript.topics[0]!.videoScript as { scenes: { startSecond: number }[] })
      .scenes[0]!;
    const r = checkSidecar(
      sidecar([
        fractionOp({
          externalRef: 'g5-scene-visual-2',
          placement: 'video_visual',
          mode: 'display',
          sceneStartSecond: scene.startSecond,
          expectedAnswer: undefined,
        }),
      ]),
      's.json',
      withScript,
    );
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('blocks until the chapter exists, and a dry plan writes nothing', async () => {
    const { run, file } = await setup();
    const check = checkSidecar(sidecar([fractionOp()]), 's.json', file);
    const early = await planVisualImport(t.db, check);
    expect(early.items[0]!.action).toBe('blocked');
    expect(early.issues[0]!.code).toBe('COURSE_NOT_FOUND');
    const planned = await planVisualImport(t.db, check, new Set(['adding-like-fractions']));
    expect(planned.items[0]!.action).toBe('create');
    await expect(run(check)).rejects.toThrow(/nothing was written/);
    expect(await t.db.selectFrom('visual_assets').selectAll().execute()).toEqual([]);
  });

  it('imports a draft, repeats as a no-op and follows draft changes', async () => {
    const { chapter, run, file } = await setup();
    await chapter();
    const check = checkSidecar(sidecar([fractionOp()]), 's.json', file);
    expect((await run(check)).done.map((d) => d.action)).toEqual(['create']);
    const first = await revisions();
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      status: 'draft',
      revision_no: 1,
      component: 'fraction_operation',
      mode: 'answer',
    });
    expect(first[0]!.expected_answer).toEqual({ value: 0.75 });

    expect((await run(check)).done.map((d) => d.action)).toEqual(['noop']);
    expect(await revisions()).toHaveLength(1);

    const changed = checkSidecar(
      sidecar([
        fractionOp({
          config: { a: 1, b: 4, c: 1, d: 4, operation: 'add' },
          expectedAnswer: { value: 0.5 },
        }),
      ]),
      's.json',
      file,
    );
    expect((await run(changed)).done.map((d) => d.action)).toEqual(['update_draft']);
    const after = await revisions();
    expect(after).toHaveLength(1);
    expect(after[0]!.config).toMatchObject({ d: 4 });
    expect(await t.db.selectFrom('visual_assets').selectAll().execute()).toHaveLength(1);
    expect((await verifyAuditChain(t.db)).ok).toBe(true);
  });

  it('never rewrites a published revision: a change is a new revision', async () => {
    const { chapter, run, file } = await setup();
    await chapter();
    const check = checkSidecar(sidecar([fractionOp()]), 's.json', file);
    await run(check);
    await t.db
      .updateTable('visual_asset_revisions')
      .set({ status: 'published', published_at: new Date() })
      .execute();

    expect((await run(check)).done.map((d) => d.action)).toEqual(['noop']);
    const changed = checkSidecar(
      sidecar([fractionOp({ prompt: bi('Yangi matn', 'Новый текст') })]),
      's.json',
      file,
    );
    expect((await run(changed)).done.map((d) => d.action)).toEqual(['new_revision']);
    const rows = await revisions();
    expect(rows.map((r) => [r.revision_no, r.status])).toEqual([
      [1, 'published'],
      [2, 'draft'],
    ]);
    expect(rows[0]!.prompt).toEqual(bi('Qo‘shing.', 'Сложите.'));
  });

  it('reports a conflict while a revision is in review', async () => {
    const { chapter, run, file } = await setup();
    await chapter();
    await run(checkSidecar(sidecar([fractionOp()]), 's.json', file));
    await t.db.updateTable('visual_asset_revisions').set({ status: 'in_review' }).execute();
    const changed = checkSidecar(
      sidecar([fractionOp({ prompt: bi('Boshqa', 'Другое') })]),
      's.json',
      file,
    );
    const plan = await planVisualImport(t.db, changed);
    expect(plan.items[0]!.action).toBe('conflict');
    expect(plan.issues[0]!.code).toBe('REVISION_IN_REVIEW');
  });

  it('the database itself refuses a changed published revision and broken rows', async () => {
    const { chapter, run, file } = await setup();
    await chapter();
    await run(checkSidecar(sidecar([fractionOp()]), 's.json', file));
    await t.db
      .updateTable('visual_asset_revisions')
      .set({ status: 'published', published_at: new Date() })
      .execute();
    await expect(
      t.db
        .updateTable('visual_asset_revisions')
        .set({ config: JSON.stringify({ a: 9 }) })
        .execute(),
    ).rejects.toThrow(/immutable/);
    await expect(t.db.deleteFrom('visual_asset_revisions').execute()).rejects.toThrow(
      /cannot be deleted/,
    );
    const [rev] = await revisions();
    const insert = (values: object) =>
      t.db
        .insertInto('visual_asset_revisions')
        .values({
          id: newId(),
          asset_id: rev!.asset_id,
          revision_no: 9,
          handoff_version: 1,
          component: 'triangle_area',
          placement: 'topic_activity',
          mode: 'explore',
          prompt: '{}',
          config: '{}',
          content_hash: 'x',
          author_id: rev!.author_id,
          ...values,
        } as never)
        .execute();
    await expect(insert({ mode: 'answer' })).rejects.toThrow();
    await expect(insert({ placement: 'question_visual' })).rejects.toThrow();
    await expect(insert({ placement: 'video_visual', mode: 'display' })).rejects.toThrow();
    await expect(insert({ status: 'draft', revision_no: 10 })).resolves.toBeDefined();
    await expect(insert({ status: 'draft', revision_no: 11 })).rejects.toThrow();
  });

  it('writes all assets of a chapter or none', async () => {
    const { chapter, actor, audit, file } = await setup();
    await chapter();
    const good = checkSidecar(
      sidecar([fractionOp(), fractionOp({ externalRef: 'g5-add-like-visual-002' })]),
      's.json',
      file,
    );
    // A row the database refuses: the second asset claims to be a question visual without a question.
    const broken: SidecarCheck = {
      ...good,
      assets: [
        good.assets[0]!,
        { ...good.assets[1]!, placement: 'question_visual', mode: 'display', expectedAnswer: null },
      ],
    };
    const plan = await planVisualImport(t.db, broken);
    await expect(applyVisualImport(t.db, audit, actor, broken, plan)).rejects.toThrow();
    expect(await t.db.selectFrom('visual_assets').selectAll().execute()).toEqual([]);
    expect(await revisions()).toEqual([]);
  });
});
