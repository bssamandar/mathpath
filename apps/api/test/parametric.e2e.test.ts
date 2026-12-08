/**
 * Handoff 2: an exercise whose numbers are drawn per learner, from the
 * sidecar check to a graded answer against an issued instance.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AppConfig } from '@mathpath/config';
import { newId, type Role } from '@mathpath/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ActivitiesService } from '../src/activities/activities.service';
import { AuditService, verifyAuditChain } from '../src/audit/audit.service';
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
const read = (name: string) =>
  JSON.parse(readFileSync(resolve(__dirname, '../../../docs/guides/examples', name), 'utf8'));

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

/** A triangle whose base and height are drawn per learner; the answer is its area. */
const triangle = (extra: Record<string, unknown> = {}) => {
  const asset: Record<string, unknown> = {
    externalRef: 'tri-generated',
    topicSlug: 'adding-like-fractions',
    component: 'triangle_area',
    placement: 'topic_activity',
    mode: 'answer',
    prompt: {
      'uz-Latn': 'Asosi {b} sm, balandligi {h} sm. Yuzini toping.',
      ru: 'Основание {b} см, высота {h} см. Найдите площадь.',
    },
    config: { base: 8, height: 6, apexOffset: 3, showGrid: false, showAltitude: true, unit: 'cm' },
    variables: { b: { int: [4, 12] }, h: { int: [3, 10] } },
    constraints: ['mod(b * h, 2) == 0'],
    bindings: [
      { path: '/base', expr: 'b' },
      { path: '/height', expr: 'h' },
    ],
    responseSpec: { type: 'numeric', expr: 'b * h / 2', unit: 'cm2' },
    ...extra,
  };
  for (const key of Object.keys(asset)) if (asset[key] === undefined) delete asset[key];
  return asset;
};
const sidecar = (assets: object[], version = 2) => ({
  handoffVersion: version,
  trackSlug: 'school-maths',
  courseSlug: 'grade-5',
  chapterSlug: 'ordinary-fractions',
  assets,
});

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
  const { file } = checkChapterFile(read('sample-chapter.json'), questions);
  await importChapter(services, actor, file!, { publishQuestions: false });
  await t.db.updateTable('topics').set({ is_free: true }).execute();
  const topic = await t.db
    .selectFrom('topics')
    .select('id')
    .where('slug', '=', 'adding-like-fractions')
    .executeTakeFirstOrThrow();
  return { admin, actor, file: file!, topicId: topic.id };
}
type Ctx = Awaited<ReturnType<typeof setup>>;

const issues = (ctx: Ctx, doc: object) => checkSidecar(doc, 's.json', ctx.file).issues;
const errorCodes = (ctx: Ctx, doc: object) =>
  issues(ctx, doc)
    .filter((i) => i.severity === 'error')
    .map((i) => i.code);

describe('generated exercise check', () => {
  it('accepts a triangle whose picture, numbers and answer agree on 20 draws', async () => {
    const ctx = await setup();
    const found = issues(ctx, sidecar([triangle()]));
    expect(found.filter((i) => i.severity === 'error')).toEqual([]);
    expect(found.map((i) => i.code)).not.toContain('ANSWER_NOT_CROSS_CHECKED');
  });

  it('catches an answer that is not what the picture shows', async () => {
    const ctx = await setup();
    const wrong = triangle({ responseSpec: { type: 'numeric', expr: 'b * h', unit: 'cm2' } });
    const found = issues(ctx, sidecar([wrong])).filter((i) => i.severity === 'error');
    expect(found[0]).toMatchObject({ code: 'BINDING_ANSWER_MISMATCH' });
    expect(found[0]!.message).toMatch(/v2-0.*"b":/s);
    expect(
      errorCodes(
        ctx,
        sidecar([triangle({ responseSpec: { type: 'numeric', expr: 'b * h / 2', unit: 'cm' } })]),
      ),
    ).toContain('UNIT_MISMATCH');
  });

  it('catches pictures that break for some draws and constraints that cannot be met', async () => {
    const ctx = await setup();
    // apex offset b + 30 puts the apex far outside the base: allowed; but height can be 0 here
    const zero = triangle({
      variables: { b: { int: [4, 12] }, h: { int: [0, 3] } },
      constraints: [],
    });
    expect(errorCodes(ctx, sidecar([zero]))).toContain('BINDING_INSTANCE_INVALID');
    const impossible = triangle({ constraints: ['b > 100'] });
    expect(errorCodes(ctx, sidecar([impossible]))).toContain('BINDING_INSTANCE_INVALID');
  });

  it('accepts the shipped generated-triangle example', async () => {
    const ctx = await setup();
    expect(
      issues(ctx, read('generated-triangle.visual.json')).filter((i) => i.severity === 'error'),
    ).toEqual([]);
  });

  it('enforces where each field belongs', async () => {
    const ctx = await setup();
    const codes = (extra: Record<string, unknown>) => errorCodes(ctx, sidecar([triangle(extra)]));
    expect(codes({ responseSpec: undefined })).toContain('ANSWER_SOURCE');
    expect(codes({ expectedAnswer: { value: 24, unit: 'cm2' } })).toContain('ANSWER_SOURCE');
    expect(codes({ variables: undefined, constraints: undefined, bindings: undefined })).toContain(
      'RESPONSE_SPEC_NEEDS_GENERATOR',
    );
    expect(codes({ mode: 'explore' })).toContain('RESPONSE_SPEC_ONLY_ANSWER');
    expect(codes({ bindings: [{ path: '/showGrid', expr: 'b' }] })).toContain('BINDING_PATH');
    expect(codes({ bindings: [{ path: '/base', expr: 'q' }] })).toContain(
      'BINDING_UNKNOWN_VARIABLE',
    );
    expect(
      codes({ component: 'geometry_3d', config: { cubes: [[0, 0, 0]], view: 'front' } }),
    ).toContain('ANSWER_COMPONENT');
    // handoff 1 knows none of these fields
    expect(errorCodes(ctx, sidecar([triangle()], 1))).toContain('UNKNOWN_FIELD');
  });

  it('keeps the exercise visible to learners only after publishing, and the db accepts it', async () => {
    const ctx = await setup();
    const check = checkSidecar(sidecar([triangle()]), 's.json', ctx.file);
    const plan = await planVisualImport(t.db, check);
    await applyVisualImport(t.db, t.app.get(AuditService), ctx.actor, check, plan);
    const rev = await t.db
      .selectFrom('visual_asset_revisions')
      .selectAll()
      .executeTakeFirstOrThrow();
    expect(rev).toMatchObject({ handoff_version: 2, mode: 'answer', expected_answer: null });
    expect(rev.generator).toMatchObject({ constraints: ['mod(b * h, 2) == 0'] });
    expect(rev.response_spec).toMatchObject({ type: 'numeric', unit: 'cm2' });
    // the same file again changes nothing
    const again = await planVisualImport(
      t.db,
      checkSidecar(sidecar([triangle()]), 's.json', ctx.file),
    );
    expect(again.items[0]!.action).toBe('noop');
    expect(await verifyAuditChain(t.db)).toMatchObject({ ok: true });
  });
});

describe('a generated exercise for a learner', () => {
  async function published() {
    const ctx = await setup();
    const check = checkSidecar(sidecar([triangle()]), 's.json', ctx.file);
    const plan = await planVisualImport(t.db, check);
    await applyVisualImport(t.db, t.app.get(AuditService), ctx.actor, check, plan);
    const rev = await t.db
      .selectFrom('visual_asset_revisions')
      .selectAll()
      .executeTakeFirstOrThrow();
    await http()
      .post(`/api/v1/studio/visual-revisions/${rev.id}/publish`)
      .set('Authorization', ctx.admin.auth)
      .expect(200);
    const content = t.app.get<AppConfig>(BUSINESS_RULES).content;
    (t.app.get(ActivitiesService) as unknown as { rules: unknown }).rules = {
      ...content,
      interactive: { enabled: true, maxTriesPerDay: 100 },
    };
    return { ...ctx, revisionId: rev.id };
  }
  const list = (auth: string, topicId: string, locale = 'uz-Latn') =>
    http().get(`/api/v1/topics/${topicId}/activities?locale=${locale}`).set('Authorization', auth);
  const answer = (auth: string, id: string, body: object) =>
    http().post(`/api/v1/activities/${id}/attempts`).set('Authorization', auth).send(body);
  const area = (params: Record<string, string>) => (Number(params.b) * Number(params.h)) / 2;

  it('shows numbers, text and picture from one instance, and keeps the key on the server', async () => {
    const { topicId, revisionId } = await published();
    const student = await userWith(['student']);
    const first = (await list(student.auth, topicId).expect(200)).body.items[0];
    const stored = await t.db
      .selectFrom('activity_instances')
      .selectAll()
      .executeTakeFirstOrThrow();
    const { b, h } = stored.params as Record<string, string>;
    expect(first).toMatchObject({
      revisionId,
      instanceId: stored.id,
      kind: 'number',
      unit: 'cm2',
      supported: true,
    });
    expect(first.prompt).toBe(`Asosi ${b} sm, balandligi ${h} sm. Yuzini toping.`);
    expect(first.config).toMatchObject({ base: Number(b), height: Number(h), unit: 'cm' });
    expect((await list(student.auth, topicId, 'ru')).body.items[0].prompt).toBe(
      `Основание ${b} см, высота ${h} см. Найдите площадь.`,
    );
    const payload = JSON.stringify(first);
    for (const secret of ['responseSpec', 'generator', 'expr', 'seed', 'variables']) {
      expect(payload).not.toContain(secret);
    }
    // visiting again gives the same task, not a new draw
    expect((await list(student.auth, topicId)).body.items[0].instanceId).toBe(stored.id);
    expect(await t.db.selectFrom('activity_instances').selectAll().execute()).toHaveLength(1);
  });

  it('grades against the issued instance only', async () => {
    const { topicId, revisionId } = await published();
    const student = await userWith(['student']);
    const other = await userWith(['student']);
    const mine = (await list(student.auth, topicId).expect(200)).body.items[0];
    const theirs = (await list(other.auth, topicId).expect(200)).body.items[0];
    expect(theirs.instanceId).not.toBe(mine.instanceId);
    const params = (id: string) =>
      t.db
        .selectFrom('activity_instances')
        .select('params')
        .where('id', '=', id)
        .executeTakeFirstOrThrow()
        .then((r) => r.params as Record<string, string>);
    const right = String(area(await params(mine.instanceId)));

    // no instance, a stranger's instance, or an unknown one: refused
    await answer(student.auth, revisionId, { value: right, unit: 'cm2' }).expect(404);
    await answer(student.auth, revisionId, {
      value: right,
      unit: 'cm2',
      instanceId: theirs.instanceId,
    }).expect(404);
    await answer(student.auth, revisionId, {
      value: right,
      unit: 'cm2',
      instanceId: newId(),
    }).expect(404);

    const wrong = String(Number(right) + 1);
    expect(
      (
        await answer(student.auth, revisionId, {
          value: wrong,
          unit: 'cm2',
          instanceId: mine.instanceId,
        }).expect(200)
      ).body,
    ).toMatchObject({ correct: false });
    expect(
      (
        await answer(student.auth, revisionId, {
          value: right,
          instanceId: mine.instanceId,
        }).expect(200)
      ).body,
    ).toMatchObject({ correct: false, reason: 'unit' });
    expect(
      (
        await answer(student.auth, revisionId, {
          value: 'x',
          unit: 'cm2',
          instanceId: mine.instanceId,
        }).expect(200)
      ).body,
    ).toMatchObject({ reason: 'format' });
    expect(
      (
        await answer(student.auth, revisionId, {
          value: right,
          unit: 'cm2',
          instanceId: mine.instanceId,
        }).expect(200)
      ).body,
    ).toMatchObject({ correct: true });

    // the stranger's own answer is judged on the stranger's numbers
    const theirRight = String(area(await params(theirs.instanceId)));
    expect(
      (
        await answer(other.auth, revisionId, {
          value: theirRight,
          unit: 'cm2',
          instanceId: theirs.instanceId,
        }).expect(200)
      ).body,
    ).toMatchObject({ correct: true });
    const rows = await t.db
      .selectFrom('activity_attempts')
      .select(['instance_id', 'correct'])
      .where('user_id', '=', student.id)
      .execute();
    expect(rows.every((r) => r.instance_id === mine.instanceId)).toBe(true);
    expect(rows).toHaveLength(3); // a typo is not a try
  });

  it('issues a new task on request without disturbing the old one', async () => {
    const { topicId, revisionId } = await published();
    const student = await userWith(['student']);
    const first = (await list(student.auth, topicId).expect(200)).body.items[0];
    const next = (
      await http()
        .post(`/api/v1/activities/${revisionId}/instances?locale=uz-Latn`)
        .set('Authorization', student.auth)
        .expect(200)
    ).body;
    expect(next.instanceId).not.toBe(first.instanceId);
    expect((await list(student.auth, topicId)).body.items[0].instanceId).toBe(next.instanceId);
    const old = await t.db
      .selectFrom('activity_instances')
      .select('id')
      .where('id', '=', first.instanceId)
      .executeTakeFirst();
    expect(old).toBeDefined();
    // an old task can still be answered
    const params = (
      await t.db
        .selectFrom('activity_instances')
        .select('params')
        .where('id', '=', first.instanceId)
        .executeTakeFirstOrThrow()
    ).params as Record<string, string>;
    await answer(student.auth, revisionId, {
      value: String(area(params)),
      unit: 'cm2',
      instanceId: first.instanceId,
    }).expect(200);
    // and a fixed exercise has no tasks to issue
    await http()
      .post(`/api/v1/activities/${newId()}/instances`)
      .set('Authorization', student.auth)
      .expect(404);
  });
});

describe('the seven handoff 2 components, from file to learner', () => {
  const sample = read('extra-components.visual.json') as {
    assets: {
      externalRef: string;
      component: string;
      expectedAnswer: { value: number; unit?: string };
    }[];
  };
  const doc = () => ({
    ...sample,
    chapterSlug: 'ordinary-fractions',
    assets: sample.assets.map((a) => ({ ...a, topicSlug: 'adding-like-fractions' })),
  });

  async function importAndPublish(assets: object[]) {
    const ctx = await setup();
    const check = checkSidecar({ ...doc(), assets }, 's.json', ctx.file);
    expect(check.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const plan = await planVisualImport(t.db, check);
    await applyVisualImport(t.db, t.app.get(AuditService), ctx.actor, check, plan);
    const revs = await t.db.selectFrom('visual_asset_revisions').select('id').execute();
    for (const r of revs)
      await http()
        .post(`/api/v1/studio/visual-revisions/${r.id}/publish`)
        .set('Authorization', ctx.admin.auth)
        .expect(200);
    const content = t.app.get<AppConfig>(BUSINESS_RULES).content;
    (t.app.get(ActivitiesService) as unknown as { rules: unknown }).rules = {
      ...content,
      interactive: { enabled: true, maxTriesPerDay: 100 },
    };
    return ctx;
  }
  const list = (auth: string, topicId: string) =>
    http().get(`/api/v1/topics/${topicId}/activities?locale=ru`).set('Authorization', auth);
  const send = (auth: string, id: string, body: object) =>
    http().post(`/api/v1/activities/${id}/attempts`).set('Authorization', auth).send(body);

  it('shows every sample to a learner without its key, and grades the stored answer', async () => {
    const ctx = await importAndPublish(doc().assets);
    const student = await userWith(['student']);
    const items = (await list(student.auth, ctx.topicId).expect(200)).body.items as {
      revisionId: string;
      ref: string;
      component: string;
      kind: string;
      supported: boolean;
      unit: string | null;
    }[];
    expect(items.map((i) => i.ref).sort()).toEqual(sample.assets.map((a) => a.externalRef).sort());
    for (const item of items) {
      const want = sample.assets.find((a) => a.externalRef === item.ref)!;
      expect(item, item.ref).toMatchObject({ supported: true, kind: 'number' });
      expect(item.unit).toBe(want.expectedAnswer.unit ?? null);
      const unit = want.expectedAnswer.unit ? { unit: want.expectedAnswer.unit } : {};
      const wrong = await send(student.auth, item.revisionId, {
        value: String(want.expectedAnswer.value + 1),
        ...unit,
      }).expect(200);
      expect(wrong.body, item.ref).toMatchObject({ correct: false });
      const right = await send(student.auth, item.revisionId, {
        value: String(want.expectedAnswer.value),
        ...unit,
      }).expect(200);
      expect(right.body, item.ref).toMatchObject({ correct: true });
    }
    expect(JSON.stringify(items)).not.toContain('expectedAnswer');
  });

  const generated = (component: string, config: object, extra: object) => ({
    externalRef: `gen-${component.replace(/_/g, '-')}`,
    topicSlug: 'adding-like-fractions',
    component,
    placement: 'topic_activity',
    mode: 'answer',
    prompt: { 'uz-Latn': 'Savol {v}.', ru: 'Вопрос {v}.' },
    config,
    ...extra,
  });

  it('keeps picture and answer on the same drawn numbers (20 draws checked on import)', async () => {
    const assets = [
      generated(
        'unit_conversion',
        { quantity: 'length', from: 'km', to: 'm', value: 2 },
        {
          variables: { v: { int: [1, 9] } },
          bindings: [{ path: '/value', expr: 'v' }],
          responseSpec: { type: 'numeric', expr: 'v * 1000', unit: 'm' },
        },
      ),
      generated(
        'polygon_angles',
        { kind: 'missing', sides: 4, knownAngles: [90, 80, 100] },
        {
          variables: { v: { int: [60, 120] } },
          constraints: ['v != 90'],
          bindings: [{ path: '/knownAngles/0', expr: 'v' }],
          responseSpec: { type: 'numeric', expr: '360 - v - 80 - 100', unit: 'degree' },
        },
      ),
      generated(
        'liquid_volume',
        { shape: 'cylinder', capacity: 500, filled: 100, unit: 'ml', ticks: 10 },
        {
          variables: { v: { int: [1, 9] } },
          bindings: [{ path: '/filled', expr: 'v * 50' }],
          responseSpec: { type: 'numeric', expr: 'v * 50', unit: 'ml' },
        },
      ),
    ];
    const ctx = await importAndPublish(assets);
    const student = await userWith(['student']);
    const items = (await list(student.auth, ctx.topicId).expect(200)).body.items as {
      revisionId: string;
      ref: string;
      instanceId: string;
      config: Record<string, unknown>;
    }[];
    expect(items).toHaveLength(3);
    const conv = items.find((i) => i.ref === 'gen-unit-conversion')!;
    const stored = await t.db
      .selectFrom('activity_instances')
      .select(['id', 'params'])
      .where('id', '=', conv.instanceId)
      .executeTakeFirstOrThrow();
    const v = Number((stored.params as Record<string, string>).v);
    expect(conv.config).toMatchObject({ value: v });
    expect(
      (
        await send(student.auth, conv.revisionId, {
          value: String(v * 1000),
          unit: 'm',
          instanceId: conv.instanceId,
        }).expect(200)
      ).body,
    ).toMatchObject({ correct: true });
    // a picture that disagrees with the answer is refused at import
    const bad = checkSidecar(
      {
        ...doc(),
        assets: [
          generated(
            'unit_conversion',
            { quantity: 'length', from: 'km', to: 'm', value: 2 },
            {
              variables: { v: { int: [1, 9] } },
              bindings: [{ path: '/value', expr: 'v' }],
              responseSpec: { type: 'numeric', expr: 'v * 100', unit: 'm' },
            },
          ),
        ],
      },
      's.json',
      ctx.file,
    );
    expect(bad.issues.map((i) => i.code)).toContain('BINDING_ANSWER_MISMATCH');
  });
});

// Learner payloads are checked field by field; a loose shape keeps the tests readable.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Item = Record<string, any>;

describe('more response types: choice, several choices, ordering, parametric matching', () => {
  const asset = (ref: string, component: string, extra: Record<string, unknown>) => ({
    externalRef: ref,
    topicSlug: 'adding-like-fractions',
    component,
    placement: 'topic_activity',
    prompt: { 'uz-Latn': 'Savol {a}.', ru: 'Вопрос {a}.' },
    ...extra,
  });
  const bi2 = (a: string, r = a) => ({ 'uz-Latn': a, ru: r });
  const file = (assets: object[]) => ({
    handoffVersion: 2,
    trackSlug: 'school-maths',
    courseSlug: 'grade-5',
    chapterSlug: 'ordinary-fractions',
    assets,
  });
  const angle = { angle: 40, showMeasure: true };
  const opts = (spec: object[]) =>
    spec.map((o, i) => ({ id: `o${i + 1}`, text: bi2(`v${i + 1}`), ...o }));

  async function publishAssets(assets: object[]) {
    const ctx = await setup();
    const check = checkSidecar(file(assets), 's.json', ctx.file);
    expect(
      check.issues
        .filter((i) => i.severity === 'error')
        .map((i) => `${i.code} ${i.pointer} ${i.message}`),
    ).toEqual([]);
    const plan = await planVisualImport(t.db, check);
    await applyVisualImport(t.db, t.app.get(AuditService), ctx.actor, check, plan);
    for (const r of await t.db.selectFrom('visual_asset_revisions').select('id').execute())
      await http()
        .post(`/api/v1/studio/visual-revisions/${r.id}/publish`)
        .set('Authorization', ctx.admin.auth)
        .expect(200);
    const content = t.app.get<AppConfig>(BUSINESS_RULES).content;
    (t.app.get(ActivitiesService) as unknown as { rules: unknown }).rules = {
      ...content,
      interactive: { enabled: true, maxTriesPerDay: 100 },
    };
    return ctx;
  }
  const items = async (auth: string, topicId: string) =>
    (
      await http()
        .get(`/api/v1/topics/${topicId}/activities?locale=uz-Latn`)
        .set('Authorization', auth)
        .expect(200)
    ).body.items as Item[];
  const send = (auth: string, id: string, body: object) =>
    http().post(`/api/v1/activities/${id}/attempts`).set('Authorization', auth).send(body);
  const params = async (instanceId: string) =>
    (
      await t.db
        .selectFrom('activity_instances')
        .select('params')
        .where('id', '=', instanceId)
        .executeTakeFirstOrThrow()
    ).params as Record<string, string>;

  it('refuses specs that cannot be graded, with the code that says why', async () => {
    const ctx = await setup();
    const codes = (a: object) =>
      checkSidecar(file([a]), 's.json', ctx.file)
        .issues.filter((i) => i.severity === 'error')
        .map((i) => i.code);
    const base = (spec: object, extra: object = {}) =>
      asset('bad-spec', 'angle_explorer', {
        mode: 'answer',
        config: angle,
        responseSpec: spec,
        ...extra,
      });
    expect(
      codes(base({ type: 'single_choice', options: opts([{ correct: true }, { correct: true }]) })),
    ).toContain('CHOICE_INVALID');
    expect(
      codes(
        base({ type: 'single_choice', options: opts([{ correct: false }, { correct: false }]) }),
      ),
    ).toContain('CHOICE_INVALID');
    expect(
      codes(
        base({ type: 'multiple_choice', options: opts([{ correct: true }, { correct: true }]) }),
      ),
    ).toContain('CHOICE_INVALID');
    expect(
      codes(
        base({
          type: 'single_choice',
          options: opts([{ correctWhen: 'a < 90' }, { correct: true }]),
        }),
      ),
    ).toContain('CHOICE_INVALID');
    expect(codes(base({ type: 'matching' }))).toContain('RESPONSE_SPEC_COMPONENT');
    expect(codes(base({ type: 'numeric', expr: '1' }))).toContain('RESPONSE_SPEC_NEEDS_GENERATOR');
    expect(
      codes(
        asset('bad-host', 'drag_drop', {
          mode: 'answer',
          config: {
            items: [{ id: 'a', text: bi2('a') }],
            targets: [{ id: 'g', text: bi2('g'), itemIds: ['a'] }],
          },
          responseSpec: {
            type: 'single_choice',
            options: opts([{ correct: true }, { correct: false }]),
          },
        }),
      ),
    ).toContain('RESPONSE_SPEC_HOST');
  });

  it('single choice follows the drawn number; the key never reaches the learner', async () => {
    const ctx = await publishAssets([
      asset('kind-of-angle', 'angle_explorer', {
        mode: 'answer',
        config: angle,
        variables: { a: { int: [20, 160] } },
        constraints: ['a != 90'],
        bindings: [{ path: '/angle', expr: 'a' }],
        responseSpec: {
          type: 'single_choice',
          options: [
            { id: 'acute', text: bi2('o‘tkir', 'острый'), correctWhen: 'a < 90' },
            { id: 'right', text: bi2('to‘g‘ri', 'прямой'), correctWhen: 'a == 90' },
            { id: 'obtuse', text: bi2('o‘tmas', 'тупой'), correctWhen: 'a > 90' },
          ],
        },
      }),
    ]);
    const student = await userWith(['student']);
    const view = (await items(student.auth, ctx.topicId))[0]!;
    expect(view).toMatchObject({ kind: 'choice', supported: true });
    expect(view.options.map((o: { id: string }) => o.id).sort()).toEqual([
      'acute',
      'obtuse',
      'right',
    ]);
    const payload = JSON.stringify(view);
    for (const secret of ['correctWhen', 'correct"', 'responseSpec', 'seed'])
      expect(payload).not.toContain(secret);
    const a = Number((await params(view.instanceId)).a);
    const right = a < 90 ? 'acute' : 'obtuse';
    const wrong = a < 90 ? 'obtuse' : 'acute';
    const body = (choice: string) => ({ choice, instanceId: view.instanceId });
    expect((await send(student.auth, view.revisionId, body(wrong)).expect(200)).body).toMatchObject(
      { correct: false },
    );
    expect(
      (await send(student.auth, view.revisionId, body('nope')).expect(200)).body,
    ).toMatchObject({ correct: false });
    expect((await send(student.auth, view.revisionId, body(right)).expect(200)).body).toMatchObject(
      { correct: true },
    );
    expect(
      (await send(student.auth, view.revisionId, { instanceId: view.instanceId }).expect(200)).body,
    ).toMatchObject({ reason: 'format' });
  });

  it('several choices need exactly the right set; ordering needs the right order', async () => {
    const ctx = await publishAssets([
      asset('primes', 'place_value', {
        mode: 'answer',
        config: { number: 7, showExpanded: false },
        responseSpec: {
          type: 'multiple_choice',
          options: opts([
            { correct: true },
            { correct: false },
            { correct: true },
            { correct: false },
          ]),
        },
      }),
      asset('sort-up', 'number_line', {
        mode: 'answer',
        config: { min: 0, max: 10, ticks: 10 },
        responseSpec: {
          type: 'ordering',
          items: ['a', 'b', 'c', 'd'].map((id) => ({ id, text: bi2(id.toUpperCase()) })),
        },
      }),
    ]);
    const student = await userWith(['student']);
    const list = await items(student.auth, ctx.topicId);
    const multi = list.find((i) => i.ref === 'primes')!;
    const order = list.find((i) => i.ref === 'sort-up')!;
    expect(multi.kind).toBe('multi');
    expect(order.kind).toBe('order');
    expect(order.options.map((o: { id: string }) => o.id)).not.toEqual(['a', 'b', 'c', 'd']);
    expect(
      (await send(student.auth, multi.revisionId, { choices: ['o1'] }).expect(200)).body,
    ).toMatchObject({ correct: false });
    expect(
      (await send(student.auth, multi.revisionId, { choices: ['o1', 'o3', 'o2'] }).expect(200))
        .body,
    ).toMatchObject({ correct: false });
    expect(
      (await send(student.auth, multi.revisionId, { choices: ['o3', 'o1'] }).expect(200)).body,
    ).toMatchObject({ correct: true });
    expect(
      (await send(student.auth, order.revisionId, { order: ['b', 'a', 'c', 'd'] }).expect(200))
        .body,
    ).toMatchObject({ correct: false });
    expect(
      (await send(student.auth, order.revisionId, { order: ['a', 'b', 'c'] }).expect(200)).body,
    ).toMatchObject({ correct: false });
    expect(
      (await send(student.auth, order.revisionId, { order: ['a', 'b', 'c', 'd'] }).expect(200))
        .body,
    ).toMatchObject({ correct: true });
    expect(JSON.stringify(list)).not.toContain('"correct"');
  });

  it('matching and construction can follow drawn numbers too', async () => {
    const ctx = await publishAssets([
      asset('pairs-gen', 'matching_pairs', {
        mode: 'explore',
        config: {
          pairs: [
            { left: bi2('{a} × 2'), right: bi2('{a * 2}') },
            { left: bi2('{a} + 1'), right: bi2('{a + 1}') },
          ],
        },
        variables: { a: { int: [2, 9] } },
        responseSpec: { type: 'matching' },
      }),
      asset('square-gen', 'geometry_constructor', {
        mode: 'explore',
        config: {
          shape: 'parallelogram',
          points: [
            [0, 0],
            [4, 0],
            [5, 3],
            [1, 3],
          ],
          tolerance: 0.05,
        },
        variables: { w: { int: [3, 8] } },
        bindings: [
          { path: '/points/1/0', expr: 'w' },
          { path: '/points/2/0', expr: 'w + 1' },
        ],
        responseSpec: { type: 'geometry_construction' },
      }),
    ]);
    const student = await userWith(['student']);
    const list = await items(student.auth, ctx.topicId);
    const pairs = list.find((i) => i.ref === 'pairs-gen')!;
    const a = Number((await params(pairs.instanceId)).a);
    expect(pairs.config.lefts).toEqual([`${a} × 2`, `${a} + 1`]);
    const at = (text: string) => pairs.config.rights.indexOf(text);
    const right = [
      [0, at(String(a * 2))],
      [1, at(String(a + 1))],
    ];
    expect(JSON.stringify(pairs)).not.toContain('responseSpec');
    expect(
      (
        await send(student.auth, pairs.revisionId, {
          pairs: [
            [0, at(String(a + 1))],
            [1, at(String(a * 2))],
          ],
          instanceId: pairs.instanceId,
        }).expect(200)
      ).body,
    ).toMatchObject({ correct: false });
    expect(
      (
        await send(student.auth, pairs.revisionId, {
          pairs: right,
          instanceId: pairs.instanceId,
        }).expect(200)
      ).body,
    ).toMatchObject({ correct: true });

    const figure = list.find((i) => i.ref === 'square-gen')!;
    const w = Number((await params(figure.instanceId)).w);
    // a parallelogram with the drawn base w, height 3: the same area and shape is accepted
    const good = [
      [0, 0],
      [w, 0],
      [w + 1, 3],
      [1, 3],
    ];
    const small = [
      [0, 0],
      [w - 1, 0],
      [w, 3],
      [1, 3],
    ];
    expect(
      (
        await send(student.auth, figure.revisionId, {
          points: small,
          instanceId: figure.instanceId,
        }).expect(200)
      ).body,
    ).toMatchObject({ correct: false });
    expect(
      (
        await send(student.auth, figure.revisionId, {
          points: good,
          instanceId: figure.instanceId,
        }).expect(200)
      ).body,
    ).toMatchObject({ correct: true });
  });
});

describe('parametric explore: sliders that move the picture', () => {
  const explorer = (extra: Record<string, unknown> = {}) => {
    const a: Record<string, unknown> = {
      externalRef: 'tri-explore',
      topicSlug: 'adding-like-fractions',
      component: 'triangle_area',
      placement: 'topic_activity',
      mode: 'explore',
      prompt: { 'uz-Latn': 'Asos va balandlikni o‘zgartiring.', ru: 'Меняйте основание и высоту.' },
      config: {
        base: 6,
        height: 4,
        apexOffset: 2,
        showGrid: false,
        showAltitude: true,
        unit: 'cm',
      },
      explore: {
        parameters: [
          {
            name: 'b',
            label: { 'uz-Latn': 'Asos', ru: 'Основание' },
            min: 3,
            max: 12,
            step: 1,
            initial: 6,
            unit: 'cm',
          },
          {
            name: 'h',
            label: { 'uz-Latn': 'Balandlik', ru: 'Высота' },
            min: 2,
            max: 10,
            step: 2,
            initial: 4,
            unit: 'cm',
          },
        ],
        readouts: [
          {
            label: { 'uz-Latn': 'Yuza', ru: 'Площадь' },
            expr: 'b * h / 2',
            unit: 'cm2',
            decimals: 1,
          },
        ],
      },
      bindings: [
        { path: '/base', expr: 'b' },
        { path: '/height', expr: 'h' },
      ],
      ...extra,
    };
    for (const k of Object.keys(a)) if (a[k] === undefined) delete a[k];
    return a;
  };
  const doc = (a: object) => ({
    handoffVersion: 2,
    trackSlug: 'school-maths',
    courseSlug: 'grade-5',
    chapterSlug: 'ordinary-fractions',
    assets: [a],
  });

  it('checks the sliders and every sampled position', async () => {
    const ctx = await setup();
    const codes = (a: object) =>
      checkSidecar(doc(a), 's.json', ctx.file)
        .issues.filter((i) => i.severity === 'error')
        .map((i) => i.code);
    expect(codes(explorer())).toEqual([]);
    expect(
      codes(
        explorer({
          bindings: [
            { path: '/base', expr: 'b' },
            { path: '/height', expr: 'h - 2' },
          ],
        }),
      ),
    ).toContain('EXPLORE_POSITION_INVALID');
    expect(codes(explorer({ bindings: undefined }))).toContain('EXPLORE_NEEDS_BINDINGS');
    expect(codes(explorer({ mode: 'display' }))).toContain('EXPLORE_MODE');
    expect(codes(explorer({ variables: { v: { int: [1, 3] } } }))).toContain(
      'EXPLORE_WITH_GENERATOR',
    );
    expect(
      codes(explorer({ placement: 'video_visual', sceneStartSecond: 3, mode: 'display' })),
    ).toEqual(expect.arrayContaining(['EXPLORE_ONLY_ACTIVITY']));
    const off = explorer() as { explore: { parameters: { initial: number }[] } };
    off.explore.parameters[1]!.initial = 5; // not on the step grid
    expect(codes(off)).toContain('SCHEMA');
    expect(codes(explorer({ bindings: [{ path: '/base', expr: 'zz' }] }))).toContain(
      'BINDING_UNKNOWN_VARIABLE',
    );
  });

  it('shows a start position, then rebuilds the picture for any slider position', async () => {
    const ctx = await setup();
    const check = checkSidecar(doc(explorer()), 's.json', ctx.file);
    const plan = await planVisualImport(t.db, check);
    await applyVisualImport(t.db, t.app.get(AuditService), ctx.actor, check, plan);
    const rev = await t.db
      .selectFrom('visual_asset_revisions')
      .selectAll()
      .executeTakeFirstOrThrow();
    expect(rev.explore).toMatchObject({ parameters: [{ name: 'b' }, { name: 'h' }] });
    await http()
      .post(`/api/v1/studio/visual-revisions/${rev.id}/publish`)
      .set('Authorization', ctx.admin.auth)
      .expect(200);
    const content = t.app.get<AppConfig>(BUSINESS_RULES).content;
    (t.app.get(ActivitiesService) as unknown as { rules: unknown }).rules = {
      ...content,
      interactive: { enabled: true, maxTriesPerDay: 100 },
    };
    const student = await userWith(['student']);
    const view = (
      await http()
        .get(`/api/v1/topics/${ctx.topicId}/activities?locale=ru`)
        .set('Authorization', student.auth)
        .expect(200)
    ).body.items[0];
    expect(view).toMatchObject({ kind: 'explore', supported: true });
    expect(view.config).toMatchObject({ base: 6, height: 4 });
    expect(view.explore.parameters[0]).toMatchObject({
      name: 'b',
      label: 'Основание',
      value: 6,
      min: 3,
      max: 12,
    });
    expect(view.explore.readouts[0]).toMatchObject({ label: 'Площадь', value: '12', unit: 'cm2' });
    expect(JSON.stringify(view)).not.toContain('"expr"');
    const move = (values: object, locale = 'uz-Latn') =>
      http()
        .post(`/api/v1/activities/${rev.id}/explore?locale=${locale}`)
        .set('Authorization', student.auth)
        .send({ values });
    const moved = (await move({ b: 10, h: 6 }).expect(200)).body;
    expect(moved.config).toMatchObject({ base: 10, height: 6 });
    expect(moved.explore.readouts[0]).toMatchObject({ label: 'Yuza', value: '30' });
    expect((await move({ b: 3, h: 2 }).expect(200)).body.explore.readouts[0].value).toBe('3');
    // not a slider position: out of range, off the step grid, missing, unknown
    await move({ b: 13, h: 6 }).expect(400);
    await move({ b: 4.5, h: 6 }).expect(400);
    await move({ b: 5, h: 5 }).expect(400);
    await move({ b: 5 }).expect(400);
    await move({ b: 5, h: 6, extra: 1 }).expect(200);
    await move({ b: 'x', h: 6 }).expect(400);
  });
});
