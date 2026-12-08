/** Interactive exercises: publishing in the studio, the learner payload, server grading. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AppConfig } from '@mathpath/config';
import { newId, type Role } from '@mathpath/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuditService, verifyAuditChain } from '../src/audit/audit.service';
import { ActivitiesService, gradeAnswer } from '../src/activities/activities.service';
import { BUSINESS_RULES } from '../src/config/tokens';
import { checkChapterFile, importChapter } from '../src/content/importer';
import { QuestionStudioService } from '../src/content/question-studio.service';
import { StructureService } from '../src/content/structure.service';
import { StudioService } from '../src/content/studio.service';
import { checkSidecar } from '../src/content/visual/check';
import { applyVisualImport, planVisualImport } from '../src/content/visual/import';
import { SessionService } from '../src/identity/session.service';
import { browser, createTestApp, skipVisualReview, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
  skipVisualReview(t);
});
afterEach(async () => {
  await t.close();
});

const http = () => browser(t.app.getHttpServer());
const bi = (a: string) => ({ 'uz-Latn': a, ru: `${a} (ru)` });

async function userWith(roles: Role[]): Promise<{ id: string; auth: string }> {
  const id = newId();
  await t.db.insertInto('users').values({ id, first_name: 'Malika' }).execute();
  await t.db
    .insertInto('user_roles')
    .values(roles.map((role) => ({ user_id: id, role })))
    .execute();
  const sessions = t.app.get(SessionService);
  const started = await sessions.start(
    id,
    { ipPrefix: null, userAgentSummary: null, requestId: null, automationSuspected: false },
    'password',
  );
  return { id, auth: `Bearer ${(await sessions.elevate(started.sessionId)).accessToken}` };
}

const asset = (extra: object) => ({
  topicSlug: 'adding-like-fractions',
  placement: 'topic_activity',
  prompt: bi('Savol'),
  ...extra,
});

/** Imports the sample chapter plus four exercises; returns revision ids by ref. */
async function setup() {
  const admin = await userWith(['admin']);
  const actor = { userId: admin.id, roles: ['admin'] as Role[] };
  const questions = t.app.get(QuestionStudioService);
  const services = {
    db: t.db,
    structure: t.app.get(StructureService),
    studio: t.app.get(StudioService),
    questions,
  };
  const chapterJson = JSON.parse(
    readFileSync(resolve(__dirname, '../../../docs/guides/examples/sample-chapter.json'), 'utf8'),
  );
  const { file } = checkChapterFile(chapterJson, questions);
  await importChapter(services, actor, file!, { publishQuestions: false });
  const check = checkSidecar(
    {
      handoffVersion: 1,
      trackSlug: 'school-maths',
      courseSlug: 'grade-5',
      chapterSlug: 'ordinary-fractions',
      assets: [
        asset({
          externalRef: 'tri-area-001',
          component: 'triangle_area',
          mode: 'answer',
          config: {
            base: 8,
            height: 6,
            apexOffset: 3,
            showGrid: true,
            showAltitude: true,
            unit: 'cm',
          },
          expectedAnswer: { value: 24, unit: 'cm2' },
        }),
        asset({
          externalRef: 'line-001',
          component: 'number_line',
          mode: 'answer',
          config: { min: 0, max: 10, ticks: 10, target: 7 },
          expectedAnswer: { value: 7 },
        }),
        asset({
          externalRef: 'frac-model-001',
          component: 'fraction_model',
          mode: 'explore',
          config: { shape: 'circle', parts: 8, target: [3, 8] },
        }),
        asset({
          externalRef: 'frac-op-001',
          component: 'fraction_operation',
          mode: 'answer',
          config: { a: 1, b: 4, c: 1, d: 2, operation: 'add' },
          expectedAnswer: { value: 0.75 },
        }),
        asset({
          externalRef: 'drag-001',
          component: 'drag_drop',
          mode: 'explore',
          config: {
            items: [
              { id: 'two', text: bi('2') },
              { id: 'three', text: bi('3') },
            ],
            targets: [
              { id: 'even', text: bi('juft'), itemIds: ['two'] },
              { id: 'odd', text: bi('toq'), itemIds: ['three'] },
            ],
          },
        }),
        asset({
          externalRef: 'match-001',
          component: 'matching_pairs',
          mode: 'explore',
          config: {
            pairs: [
              { left: bi('1/2'), right: bi('0,5') },
              { left: bi('1/4'), right: bi('0,25') },
              { left: bi('3/4'), right: bi('0,75') },
            ],
          },
        }),
        asset({
          externalRef: 'build-001',
          component: 'geometry_constructor',
          mode: 'explore',
          config: {
            shape: 'parallelogram',
            points: [
              [0, 0],
              [4, 0],
              [5, 3],
              [1, 3],
            ],
            tolerance: 0.1,
          },
        }),
      ],
    },
    's.json',
    file,
  );
  expect(check.issues.filter((i) => i.severity === 'error')).toEqual([]);
  const plan = await planVisualImport(t.db, check);
  await applyVisualImport(t.db, t.app.get(AuditService), actor, check, plan);
  const rows = await t.db
    .selectFrom('visual_asset_revisions as r')
    .innerJoin('visual_assets as a', 'a.id', 'r.asset_id')
    .select(['r.id', 'a.external_ref', 'a.topic_id'])
    .execute();
  const ids = Object.fromEntries(rows.map((r) => [r.external_ref, r.id]));
  await t.db.updateTable('topics').set({ is_free: true }).execute();
  // A component this build cannot draw yet (handoff 2 adds it): stored directly, as a later import would.
  const future = newId();
  const first = await t.db
    .selectFrom('visual_assets')
    .selectAll()
    .limit(1)
    .executeTakeFirstOrThrow();
  const futureAsset = newId();
  await t.db
    .insertInto('visual_assets')
    .values({ ...first, id: futureAsset, external_ref: 'future-001' })
    .execute();
  await t.db
    .insertInto('visual_asset_revisions')
    .values({
      id: future,
      asset_id: futureAsset,
      revision_no: 1,
      handoff_version: 1,
      component: 'hologram_viewer',
      placement: 'topic_activity',
      mode: 'explore',
      prompt: JSON.stringify(bi('Savol')),
      config: JSON.stringify({}),
      content_hash: 'x',
      author_id: admin.id,
    })
    .execute();
  ids['future-001'] = future;
  return { admin, ids, topicId: rows[0]!.topic_id };
}

/** The shipped config is frozen, so a test swaps the settings the service reads. */
const turnOn = (maxTriesPerDay = 100) => {
  const content = t.app.get<AppConfig>(BUSINESS_RULES).content;
  (t.app.get(ActivitiesService) as unknown as { rules: unknown }).rules = {
    ...content,
    interactive: { enabled: true, maxTriesPerDay },
  };
};
const publish = (auth: string, id: string) =>
  http().post(`/api/v1/studio/visual-revisions/${id}/publish`).set('Authorization', auth);
const list = (auth: string, topicId: string) =>
  http().get(`/api/v1/topics/${topicId}/activities`).set('Authorization', auth);
const attempt = (auth: string, id: string, body: object) =>
  http().post(`/api/v1/activities/${id}/attempts`).set('Authorization', auth).send(body);

describe('grading', () => {
  it('grades a fraction answer typed as a fraction', async () => {
    turnOn();
    const { admin, ids } = await setup();
    await publish(admin.auth, ids['frac-op-001']!).expect(200);
    const student = await userWith(['student']);
    expect(
      (await attempt(student.auth, ids['frac-op-001']!, { value: '3/4' }).expect(200)).body,
    ).toMatchObject({ correct: true });
  });
  it('compares exactly and accepts fractions, decimals and a comma', () => {
    const want = { value: 0.75 };
    expect(gradeAnswer(want, { value: '3/4' }).correct).toBe(true);
    expect(gradeAnswer(want, { value: '0,75' }).correct).toBe(true);
    expect(gradeAnswer(want, { value: '0.7' }).correct).toBe(false);
    expect(gradeAnswer(want, { value: 'abc' })).toEqual({ correct: false, reason: 'format' });
  });
  it('accepts grouped thousands with any space and rejects wrong groups (F-04)', () => {
    const want = { value: 500000 };
    for (const v of ['500000', '500 000', '500\u00a0000', '500\u202f000']) {
      expect(gradeAnswer(want, { value: v }), JSON.stringify(v)).toEqual({ correct: true });
    }
    expect(gradeAnswer(want, { value: '50 0000' })).toEqual({ correct: false, reason: 'format' });
    expect(gradeAnswer({ value: 22.5 }, { value: '22,5' }).correct).toBe(true);
    expect(gradeAnswer({ value: 22.5 }, { value: '22.5' }).correct).toBe(true);
    expect(gradeAnswer({ value: 22.5 }, { value: '22,6' }).correct).toBe(false);
    expect(gradeAnswer({ value: 5938263 }, { value: '5 938 263' }).correct).toBe(true);
  });
  it('needs the unit when the answer has one', () => {
    const want = { value: 24, unit: 'cm2' };
    expect(gradeAnswer(want, { value: '24', unit: 'cm2' }).correct).toBe(true);
    expect(gradeAnswer(want, { value: '24' })).toEqual({ correct: false, reason: 'unit' });
  });
});

describe('interactive exercises', () => {
  it('shows nothing to learners while the feature is off', async () => {
    const { admin, ids, topicId } = await setup();
    await publish(admin.auth, ids['line-001']!).expect(200);
    const student = await userWith(['student']);
    expect((await list(student.auth, topicId).expect(200)).body.items).toEqual([]);
    await attempt(student.auth, ids['line-001']!, { value: '7' }).expect(404);
  });

  it('shows only published exercises and never the expected answer', async () => {
    turnOn();
    const { admin, ids, topicId } = await setup();
    const student = await userWith(['student']);
    expect((await list(student.auth, topicId).expect(200)).body.items).toEqual([]);

    for (const ref of ['tri-area-001', 'line-001', 'frac-model-001', 'frac-op-001', 'future-001'])
      await publish(admin.auth, ids[ref]!).expect(200);
    const { items } = (await list(student.auth, topicId).expect(200)).body;
    expect(items.map((i: { ref: string }) => i.ref).sort()).toEqual([
      'frac-model-001',
      'frac-op-001',
      'future-001',
      'line-001',
      'tri-area-001',
    ]);
    const tri = items.find((i: { ref: string }) => i.ref === 'tri-area-001');
    expect(tri).toMatchObject({ supported: true, unit: 'cm2', mode: 'answer', done: false });
    expect(items.find((i: { ref: string }) => i.ref === 'frac-op-001').supported).toBe(true);
    expect(items.find((i: { ref: string }) => i.ref === 'future-001').supported).toBe(false);
    expect(JSON.stringify(items)).not.toContain('expected');
    expect(items[0].prompt).toBe('Savol');
  });

  it('grades on the server, keeps tries and marks the exercise done', async () => {
    turnOn();
    const { admin, ids, topicId } = await setup();
    await publish(admin.auth, ids['tri-area-001']!).expect(200);
    const student = await userWith(['student']);

    expect(
      (await attempt(student.auth, ids['tri-area-001']!, { value: 'x' }).expect(200)).body,
    ).toMatchObject({ correct: false, reason: 'format' });
    expect(
      (await attempt(student.auth, ids['tri-area-001']!, { value: '48', unit: 'cm2' })).body,
    ).toMatchObject({ correct: false });
    expect(
      (await attempt(student.auth, ids['tri-area-001']!, { value: '24', unit: 'cm2' }).expect(200))
        .body,
    ).toMatchObject({ correct: true, triesLeft: 98 });
    const { items } = (await list(student.auth, topicId)).body;
    expect(items[0].done).toBe(true);
    const typo = await t.db.selectFrom('activity_attempts').select('correct').execute();
    expect(typo).toHaveLength(2); // the format error is not a try
  });

  it('records an explore exercise as finished, and refuses an unpublished or unsupported one', async () => {
    turnOn();
    const { admin, ids } = await setup();
    await publish(admin.auth, ids['frac-model-001']!).expect(200);
    await publish(admin.auth, ids['future-001']!).expect(200);
    const student = await userWith(['student']);
    expect((await attempt(student.auth, ids['frac-model-001']!, {}).expect(200)).body.correct).toBe(
      null,
    );
    await attempt(student.auth, ids['line-001']!, { value: '7' }).expect(404); // draft
    await attempt(student.auth, ids['future-001']!, {}).expect(404); // no renderer yet
  });

  it('limits tries per day', async () => {
    turnOn(2);
    const { admin, ids } = await setup();
    await publish(admin.auth, ids['line-001']!).expect(200);
    const student = await userWith(['student']);
    await attempt(student.auth, ids['line-001']!, { value: '1' }).expect(200);
    await attempt(student.auth, ids['line-001']!, { value: '2' }).expect(200);
    await attempt(student.auth, ids['line-001']!, { value: '7' }).expect(429);
  });

  it('keeps one published revision per exercise and audits publishing', async () => {
    turnOn();
    const { admin, ids } = await setup();
    await publish(admin.auth, ids['line-001']!).expect(200);
    await publish(admin.auth, ids['line-001']!).expect(200); // again: no change
    const author = await userWith(['author']);
    await publish(author.auth, ids['frac-model-001']!).expect(403);
    const published = await t.db
      .selectFrom('visual_asset_revisions')
      .select('status')
      .where('status', '=', 'published')
      .execute();
    expect(published).toHaveLength(1);
    expect(await verifyAuditChain(t.db)).toMatchObject({ ok: true });
  });

  it('grades sorting, matching and construction on the server without sending the key', async () => {
    turnOn();
    const { admin, ids, topicId } = await setup();
    for (const ref of ['drag-001', 'match-001', 'build-001'])
      await publish(admin.auth, ids[ref]!).expect(200);
    const student = await userWith(['student']);
    const { items } = (await list(student.auth, topicId).expect(200)).body;
    const by = (ref: string) => items.find((i: { ref: string }) => i.ref === ref);
    expect(by('drag-001')).toMatchObject({ kind: 'drag_drop', supported: true });
    expect(by('match-001')).toMatchObject({ kind: 'matching' });
    expect(by('build-001')).toMatchObject({ kind: 'construct' });
    const payload = JSON.stringify(items);
    for (const secret of ['itemIds', '"pairs"', '"points"', 'tolerance'])
      expect(payload).not.toContain(secret);

    const drag = ids['drag-001']!;
    expect(
      (await attempt(student.auth, drag, { placements: { two: 'odd', three: 'even' } }).expect(200))
        .body.correct,
    ).toBe(false);
    expect(
      (await attempt(student.auth, drag, { placements: { two: 'even', three: 'odd' } }).expect(200))
        .body.correct,
    ).toBe(true);

    const rights: string[] = by('match-001').config.rights;
    const lefts = ['0,5', '0,25', '0,75'];
    const pairs = lefts.map((r, left) => [left, rights.indexOf(r)]);
    expect(
      (await attempt(student.auth, ids['match-001']!, { pairs }).expect(200)).body.correct,
    ).toBe(true);
    expect(
      (
        await attempt(student.auth, ids['match-001']!, {
          pairs: pairs.map(([l, r]) => [l, (r! + 1) % 3]),
        }).expect(200)
      ).body.correct,
    ).toBe(false);

    const build = ids['build-001']!;
    expect(
      (
        await attempt(student.auth, build, {
          // the same parallelogram, moved (F-44: a copy, not just the same area)
          points: [
            [2, 1],
            [6, 1],
            [7, 4],
            [3, 4],
          ],
        }).expect(200)
      ).body.correct,
    ).toBe(true);
    expect(
      (
        await attempt(student.auth, build, {
          // a rectangle with the same area is not a copy
          points: [
            [0, 0],
            [4, 0],
            [4, 3],
            [0, 3],
          ],
        }).expect(200)
      ).body.correct,
    ).toBe(false);
    expect(
      (
        await attempt(student.auth, build, {
          points: [
            [0, 0],
            [6, 0],
            [4, 3],
            [1, 3],
          ],
        }).expect(200)
      ).body.correct,
    ).toBe(false);
    await attempt(student.auth, build, { points: [[0, 0]] }).expect(400);
    await attempt(student.auth, build, { extra: true }).expect(400);
  });

  it('counts a finished exercise as starting the topic, without touching mastery', async () => {
    turnOn();
    const { admin, ids, topicId } = await setup();
    await publish(admin.auth, ids['frac-model-001']!).expect(200);
    const student = await userWith(['student']);
    expect(await t.db.selectFrom('topic_progress').selectAll().execute()).toEqual([]);
    await attempt(student.auth, ids['frac-model-001']!, {}).expect(200);
    const row = await t.db.selectFrom('topic_progress').selectAll().executeTakeFirstOrThrow();
    expect(row).toMatchObject({
      user_id: student.id,
      topic_id: topicId,
      state: 'learning',
      mastery: null,
    });
    // a wrong answer does not start it
    await publish(admin.auth, ids['line-001']!).expect(200);
    await t.db.deleteFrom('topic_progress').execute();
    await attempt(student.auth, ids['line-001']!, { value: '3' }).expect(200);
    expect(await t.db.selectFrom('topic_progress').selectAll().execute()).toEqual([]);
  });
});
