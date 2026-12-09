/**
 * Chapters 5, 11, 12 and 13 through the real learner API (Codex QA item 8):
 * the test assets in fixtures/compat-assets.ts are imported, published and
 * answered by a signed-in student, right and wrong, graded on the server.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AppConfig } from '@mathpath/config';
import { newId, type Role } from '@mathpath/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ActivitiesService } from '../src/activities/activities.service';
import { AuditService } from '../src/audit/audit.service';
import { BUSINESS_RULES } from '../src/config/tokens';
import { checkChapterFile, importChapter } from '../src/content/importer';
import { QuestionStudioService } from '../src/content/question-studio.service';
import { StructureService } from '../src/content/structure.service';
import { StudioService } from '../src/content/studio.service';
import { checkSidecar } from '../src/content/visual/check';
import { applyVisualImport, planVisualImport } from '../src/content/visual/import';
import { SessionService } from '../src/identity/session.service';
import { PROBES } from './fixtures/compat-assets';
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
const demo = () =>
  JSON.parse(
    readFileSync(
      resolve(__dirname, '../../../docs/contracts/examples/components/_components-demo.json'),
      'utf8',
    ),
  );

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

async function publish() {
  const admin = await userWith(['admin']);
  const actor = { userId: admin.id, roles: ['admin'] as Role[] };
  const questions = t.app.get(QuestionStudioService);
  const services = {
    db: t.db,
    structure: t.app.get(StructureService),
    studio: t.app.get(StudioService),
    questions,
  };
  const { file } = checkChapterFile(demo(), questions);
  await importChapter(services, actor, file!, { publishQuestions: false });
  await t.db.updateTable('topics').set({ is_free: true }).execute();
  const assets = Object.entries(PROBES).map(([name, a], i) => ({
    externalRef: `compat-${i + 1}`,
    topicSlug: 'demo-topic',
    placement: 'topic_activity',
    prompt: { 'uz-Latn': `Savol ${name}`, ru: `Задание ${name}` },
    ...a,
  }));
  const doc = {
    handoffVersion: 2,
    trackSlug: 'school-maths',
    courseSlug: 'grade-5',
    chapterSlug: 'components-demo',
    assets,
  };
  const check = checkSidecar(doc, 'compat.visual.json', file!);
  expect(check.issues.filter((i) => i.severity === 'error')).toEqual([]);
  const plan = await planVisualImport(t.db, check);
  await applyVisualImport(t.db, t.app.get(AuditService), actor, check, plan);
  const revs = await t.db
    .selectFrom('visual_asset_revisions as r')
    .innerJoin('visual_assets as a', 'a.id', 'r.asset_id')
    .select(['r.id', 'a.external_ref'])
    .execute();
  for (const r of revs)
    await http()
      .post(`/api/v1/studio/visual-revisions/${r.id}/publish`)
      .set('Authorization', admin.auth)
      .expect(200);
  const content = t.app.get<AppConfig>(BUSINESS_RULES).content;
  (t.app.get(ActivitiesService) as unknown as { rules: unknown }).rules = {
    ...content,
    interactive: { enabled: true, maxTriesPerDay: 100 },
  };
  const topic = await t.db.selectFrom('topics').select('id').executeTakeFirstOrThrow();
  const names = Object.keys(PROBES);
  const idOf = (name: string) =>
    revs.find((r) => r.external_ref === `compat-${names.indexOf(name) + 1}`)!.id;
  return { topicId: topic.id, idOf };
}

describe('chapters 5, 11, 12, 13 for a learner', () => {
  it('lists every test asset as supported and grades each right and wrong answer on the server', async () => {
    const { topicId, idOf } = await publish();
    const student = await userWith(['student']);
    const items = (
      await http()
        .get(`/api/v1/topics/${topicId}/activities`)
        .set('Authorization', student.auth)
        .expect(200)
    ).body.items as {
      revisionId: string;
      supported: boolean;
      config: unknown;
      instanceId?: string;
      options?: { id: string }[];
    }[];
    expect(items.length).toBe(Object.keys(PROBES).length);
    expect(items.filter((i) => !i.supported)).toEqual([]);
    const item = (name: string) => items.find((i) => i.revisionId === idOf(name))!;
    const send = (name: string, body: object) =>
      http()
        .post(`/api/v1/activities/${idOf(name)}/attempts`)
        .set('Authorization', student.auth)
        .send({ ...body, ...(item(name).instanceId ? { instanceId: item(name).instanceId } : {}) })
        .expect(200)
        .then((r) => r.body.correct as boolean);

    // chapter 5
    const cubes = 'ch5 geometry_3d counted (fixed answer)';
    expect(await send(cubes, { value: '5' })).toBe(false);
    expect(await send(cubes, { value: '4' })).toBe(true);
    expect(await send('ch5 cube_volume m3', { value: '24', unit: 'm3' })).toBe(true);
    expect(await send('ch5 unit_conversion m3 to cm3', { value: '1 000 000', unit: 'cm3' })).toBe(
      true,
    );
    expect(await send('ch5 unit_conversion dm3 to l', { value: '20', unit: 'l' })).toBe(false);
    expect(await send('ch5 drag_drop', { placements: { a: 'small', b: 'big' } })).toBe(false);
    expect(await send('ch5 drag_drop', { placements: { a: 'big', b: 'small' } })).toBe(true);

    // chapter 11: the unknown angle is graded, its measure is not sent
    const pair = 'ch11 angle_relationships unknown hidden';
    expect(await send(pair, { value: '50', unit: 'degree' })).toBe(true);
    expect(JSON.stringify(item(pair).config)).not.toContain('50');

    // chapter 12: a fixed ordering, and a triangle built from base and height
    const order = 'ch12 ordering without variables';
    expect(await send(order, { order: ['two', 'one', 'three'] })).toBe(false);
    expect(await send(order, { order: ['one', 'two', 'three'] })).toBe(true);
    const tri = 'ch12 triangle construction by base and height';
    expect(
      await send(tri, {
        points: [
          [1, 1],
          [6, 1],
          [9, 5],
        ],
      }),
    ).toBe(true);
    expect(
      await send(tri, {
        points: [
          [0, 0],
          [5, 0],
          [2, 3],
        ],
      }),
    ).toBe(false);

    // chapter 13: the figure follows the learner's own numbers
    const para = 'ch13 parametric geometry_constructor /points';
    const instance = await t.db
      .selectFrom('activity_instances')
      .select('params')
      .where('revision_id', '=', idOf(para))
      .executeTakeFirstOrThrow();
    const { b, h } = instance.params as Record<string, string>;
    const [B, H] = [Number(b), Number(h)];
    expect(
      await send(para, {
        points: [
          [0, 0],
          [B, 0],
          [B + 1, H],
          [1, H],
        ],
      }),
    ).toBe(true);
    expect(
      await send(para, {
        points: [
          [0, 0],
          [B + 1, 0],
          [B + 2, H],
          [1, H],
        ],
      }),
    ).toBe(false);
    expect(JSON.stringify(item(para).config)).not.toContain('points');

    const sum = 'ch13 polygon_angles constant /sides=4, sum, single_choice';
    expect(item(sum).config).toMatchObject({ sides: 4, kind: 'sum' });
    expect(await send(sum, { choice: 'one-eighty' })).toBe(false);
    expect(await send(sum, { choice: 'three-sixty' })).toBe(true);
    expect(
      await send('ch13 rhombus construction', {
        points: [
          [2, 2],
          [7, 2],
          [10, 6],
          [5, 6],
        ],
      }),
    ).toBe(true);
    expect(
      await send('ch13 rhombus construction', {
        points: [
          [0, 0],
          [5, 0],
          [7, 4],
          [2, 4],
        ],
      }),
    ).toBe(false);
    expect(
      await send('ch13 trapezoid construction', {
        points: [
          [0, 0],
          [6, 0],
          [5, 3],
          [1, 3],
        ],
      }),
    ).toBe(true);
    expect(
      await send('ch13 trapezoid construction', {
        points: [
          [0, 0],
          [6, 0],
          [4, 3],
          [2, 3],
        ],
      }),
    ).toBe(false);
  });

  it('moves the trapezoid explorer with its sliders on the server', async () => {
    const { idOf } = await publish();
    const student = await userWith(['student']);
    const res = await http()
      .post(`/api/v1/activities/${idOf('ch13 quadrilateral_explorer sliders')}/explore`)
      .set('Authorization', student.auth)
      .send({ values: { h: 2, t: 6 } })
      .expect(200);
    expect(res.body.config).toMatchObject({ height: 2, topBase: 6, base: 8 });
    expect(res.body.explore.readouts[0].value).toBe('14');
  });
});
