/**
 * F-18: what a learner's browser receives for an exercise never holds its
 * answer. Every component sample is imported, published and listed through
 * the real HTTP API as a signed-in student; then each payload is searched for
 * key fields and for fields that simply hold the expected value.
 */
import { readdirSync, readFileSync } from 'node:fs';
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
const dir = resolve(__dirname, '../../../docs/contracts/examples/components');
const read = (name: string) => JSON.parse(readFileSync(resolve(dir, name), 'utf8'));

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

/** A test fixture, not content: a seven-digit number with zeros inside, drawn per learner. */
const generatedPlaceValue = {
  externalRef: 'secrecy-place-value-generated',
  topicSlug: 'demo-topic',
  component: 'place_value',
  placement: 'topic_activity',
  mode: 'answer',
  prompt: { 'uz-Latn': 'Sonni yozing.', ru: 'Запишите число.' },
  config: { number: 9010060, showExpanded: false, view: 'table', showClasses: true },
  variables: { a: { int: [1, 9] }, b: { int: [1, 9] }, c: { int: [1, 9] } },
  bindings: [{ path: '/number', expr: 'a * 1000000 + b * 10000 + c * 10' }],
  responseSpec: { type: 'numeric', expr: 'a * 1000000 + b * 10000 + c * 10' },
};

async function publishAll() {
  const admin = await userWith(['admin']);
  const actor = { userId: admin.id, roles: ['admin'] as Role[] };
  const questions = t.app.get(QuestionStudioService);
  const services = {
    db: t.db,
    structure: t.app.get(StructureService),
    studio: t.app.get(StudioService),
    questions,
  };
  const { file } = checkChapterFile(read('_components-demo.json'), questions);
  await importChapter(services, actor, file!, { publishQuestions: false });
  await t.db.updateTable('topics').set({ is_free: true }).execute();
  const sidecars = readdirSync(dir)
    .filter((f) => f.endsWith('.visual.json'))
    .map((f) => read(f));
  const first = sidecars[0];
  sidecars.push({ ...first, handoffVersion: 2, assets: [generatedPlaceValue] });
  for (const doc of sidecars) {
    const check = checkSidecar(doc, 'x.visual.json', file!);
    expect(check.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const plan = await planVisualImport(t.db, check);
    await applyVisualImport(t.db, t.app.get(AuditService), actor, check, plan);
  }
  const revisions = await t.db
    .selectFrom('visual_asset_revisions as r')
    .innerJoin('visual_assets as a', 'a.id', 'r.asset_id')
    .select(['r.id', 'a.external_ref', 'r.mode', 'r.expected_answer', 'r.config'])
    .execute();
  for (const r of revisions) {
    await http()
      .post(`/api/v1/studio/visual-revisions/${r.id}/publish`)
      .set('Authorization', admin.auth)
      .expect(200);
  }
  const content = t.app.get<AppConfig>(BUSINESS_RULES).content;
  (t.app.get(ActivitiesService) as unknown as { rules: unknown }).rules = {
    ...content,
    interactive: { enabled: true, maxTriesPerDay: 100 },
  };
  const topic = await t.db.selectFrom('topics').select('id').executeTakeFirstOrThrow();
  return { admin, revisions, topicId: topic.id };
}

/** Field names that only a grader needs. None may reach a learner. */
const KEY_FIELDS = [
  'expectedAnswer',
  'expected_answer',
  'responseSpec',
  'response_spec',
  'answerExpr',
  'correctOptionIds',
  'correctWhen',
  'itemIds',
  'tolerance',
  'variables',
  'bindings',
  'generator',
  'constraints',
  'seed',
  'expr',
];

/** Every key path in a JSON value whose value equals `want` (numbers compared by value). */
function fieldsHolding(value: unknown, want: number, path = ''): string[] {
  if (typeof value === 'number' || typeof value === 'string') {
    return value !== '' && Number(value) === want ? [path] : [];
  }
  if (Array.isArray(value)) return value.flatMap((v, i) => fieldsHolding(v, want, `${path}/${i}`));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => fieldsHolding(v, want, `${path}/${k}`));
  }
  return [];
}

describe('answer secrecy for learners (F-18)', () => {
  it('sends no key field and no field that holds the answer, for all 26 components', async () => {
    const { revisions, topicId } = await publishAll();
    const student = await userWith(['student']);
    for (const locale of ['uz-Latn', 'ru']) {
      const items = (
        await http()
          .get(`/api/v1/topics/${topicId}/activities?locale=${locale}`)
          .set('Authorization', student.auth)
          .expect(200)
      ).body.items as Record<string, unknown>[];
      expect(items.length).toBe(revisions.length);
      const found: string[] = [];
      const components = new Set(items.map((i) => i.component));
      expect(components.size).toBe(26);
      for (const item of items) {
        const keys = JSON.stringify(item).match(/"([A-Za-z_]+)":/g) ?? [];
        for (const field of KEY_FIELDS) {
          expect(keys, `${item.ref}: ${field}`).not.toContain(`"${field}":`);
        }
        const rev = revisions.find((r) => r.id === item.revisionId)!;
        const answer = rev.expected_answer?.value;
        if (rev.mode === 'answer' && typeof answer === 'number') {
          // values a learner works out from the picture are the task; a field equal to the answer is a leak
          found.push(...fieldsHolding(item.config, answer).map((p) => `${item.component}${p}`));
        }
      }
      expect(found.filter((f) => !INHERENT.has(f))).toEqual([]);
      const byComponent = (c: string) => items.filter((i) => i.component === c);
      for (const pv of byComponent('place_value').filter((i) => i.mode === 'answer')) {
        const config = pv.config as Record<string, unknown>;
        expect(config).not.toHaveProperty('number');
        expect(Array.isArray(config.places)).toBe(true);
      }
      for (const nl of byComponent('number_line').filter((i) => i.mode === 'answer')) {
        expect(nl.config).not.toHaveProperty('target');
      }
      for (const a of [...byComponent('angle_explorer'), ...byComponent('protractor')]) {
        if (a.mode !== 'answer') continue;
        expect(a.config).not.toHaveProperty('angle');
        expect(a.config).toMatchObject({ showMeasure: false });
      }
      for (const lv of byComponent('liquid_volume').filter((i) => i.mode === 'answer')) {
        expect(lv.config).not.toHaveProperty('filled');
      }
      for (const g of byComponent('geometry_constructor')) {
        expect(g.config).not.toHaveProperty('points');
      }
    }
  });

  it('keeps the generated place value number off the wire, digits and middle zeros kept, and still grades it', async () => {
    const { revisions, topicId } = await publishAll();
    const student = await userWith(['student']);
    const items = (
      await http()
        .get(`/api/v1/topics/${topicId}/activities`)
        .set('Authorization', student.auth)
        .expect(200)
    ).body.items as Record<string, unknown>[];
    const rev = revisions.find((r) => r.external_ref === generatedPlaceValue.externalRef)!;
    const item = items.find((i) => i.revisionId === rev.id)!;
    const instance = await t.db
      .selectFrom('activity_instances')
      .selectAll()
      .where('revision_id', '=', rev.id)
      .executeTakeFirstOrThrow();
    const { a, b, c } = instance.params as Record<string, string>;
    const number = Number(a) * 1_000_000 + Number(b) * 10_000 + Number(c) * 10;
    const body = JSON.stringify(item);
    expect(body).not.toContain(String(number));
    expect(fieldsHolding(item, number)).toEqual([]);
    const places = (item.config as { places: { place: number; digit: number }[] }).places;
    expect(places.map((p) => p.digit).join('')).toBe(String(number));
    expect(places.map((p) => p.place)).toEqual([6, 5, 4, 3, 2, 1, 0]);
    expect(item.config).toMatchObject({ view: 'table', showClasses: true });

    const attempt = (value: string) =>
      http()
        .post(`/api/v1/activities/${rev.id}/attempts`)
        .set('Authorization', student.auth)
        .send({ value, instanceId: item.instanceId });
    expect((await attempt(String(number + 10)).expect(200)).body).toMatchObject({
      correct: false,
    });
    expect((await attempt(String(number)).expect(200)).body).toMatchObject({ correct: true });
  });

  it('grades the components whose picture was reduced from the stored config', async () => {
    const { revisions, topicId } = await publishAll();
    const student = await userWith(['student']);
    await http()
      .get(`/api/v1/topics/${topicId}/activities`)
      .set('Authorization', student.auth)
      .expect(200);
    const reduced = revisions.filter(
      (r) =>
        r.mode === 'answer' &&
        typeof r.expected_answer?.value === 'number' &&
        [
          'demo-place-value',
          'demo-number-line',
          'demo-angle-explorer',
          'demo-protractor',
          'demo-liquid-volume',
        ].includes(r.external_ref),
    );
    expect(reduced.length).toBeGreaterThan(0);
    for (const r of reduced) {
      const unit = r.expected_answer?.unit;
      const res = await http()
        .post(`/api/v1/activities/${r.id}/attempts`)
        .set('Authorization', student.auth)
        .send({ value: String(r.expected_answer!.value), ...(unit ? { unit } : {}) })
        .expect(200);
      expect(res.body, r.external_ref).toMatchObject({ correct: true });
    }
  });

  it('shows authors in the Studio preview the learner picture plus the answer, and refuses students', async () => {
    const { admin, topicId } = await publishAll();
    const student = await userWith(['student']);
    const body = { handoffVersion: 2, asset: generatedPlaceValue, variants: 5 };
    const res = await http()
      .post(`/api/v1/studio/topics/${topicId}/visuals/check`)
      .set('Authorization', admin.auth)
      .send(body)
      .expect(200);
    expect(res.body.ok).toBe(true);
    for (const v of res.body.variants) {
      for (const locale of ['uz-Latn', 'ru']) {
        const config = v.views[locale].config;
        expect(config).not.toHaveProperty('number');
        expect(config.places.map((p: { digit: number }) => p.digit).join('')).toBe(
          String(v.answer),
        );
      }
    }
    const denied = await http()
      .post(`/api/v1/studio/topics/${topicId}/visuals/check`)
      .set('Authorization', student.auth)
      .send(body);
    expect(denied.status).toBe(403);
  });
});

/**
 * Picture data that is the task itself: a chart's bars, a shaded grid, a
 * scale reading the learner computes with. Listed so a new leak is not hidden
 * among them; each entry is explained in the security audit report.
 */
const INHERENT = new Set<string>([
  // the sample's values are 4, 8, 6, 4: one given value happens to equal the mean
  'average_balance/values/2',
  // a 10 x 10 grid: the shaded count is the picture itself and its screen reader label
  'percentage_grid/percent',
  // the sample's known angles are 90, 80, 100: the missing 90 equals a given one by chance
  'polygon_angles/knownAngles/0',
]);
