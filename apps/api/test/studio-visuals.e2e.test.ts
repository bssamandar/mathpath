/**
 * Studio screens for visuals: check while typing, 20 variants in two languages,
 * save as a draft, review by a second person, publish only when approved.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AppConfig } from '@mathpath/config';
import { newId, type Role } from '@mathpath/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUSINESS_RULES } from '../src/config/tokens';
import { checkChapterFile, importChapter } from '../src/content/importer';
import { QuestionStudioService } from '../src/content/question-studio.service';
import { StructureService } from '../src/content/structure.service';
import { StudioService } from '../src/content/studio.service';
import { SessionService } from '../src/identity/session.service';
import { browser, createTestApp, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

const http = () => browser(t.app.getHttpServer());
const sample = () =>
  JSON.parse(
    readFileSync(resolve(__dirname, '../../../docs/guides/examples/sample-chapter.json'), 'utf8'),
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

const triangle = (extra: Record<string, unknown> = {}) => ({
  externalRef: 'tri-generated',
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
});

async function setup() {
  const admin = await userWith(['admin']);
  const questions = t.app.get(QuestionStudioService);
  const { file } = checkChapterFile(sample(), questions);
  await importChapter(
    {
      db: t.db,
      structure: t.app.get(StructureService),
      studio: t.app.get(StudioService),
      questions,
    },
    { userId: admin.id, roles: ['admin'] as Role[] },
    file!,
    { publishQuestions: false },
  );
  const topic = await t.db
    .selectFrom('topics')
    .select('id')
    .where('slug', '=', 'adding-like-fractions')
    .executeTakeFirstOrThrow();
  return { admin, topicId: topic.id };
}
const check = (auth: string, topicId: string, body: object) =>
  http()
    .post(`/api/v1/studio/topics/${topicId}/visuals/check`)
    .set('Authorization', auth)
    .send(body);
const save = (auth: string, topicId: string, body: object) =>
  http().post(`/api/v1/studio/topics/${topicId}/visuals`).set('Authorization', auth).send(body);
const act = (auth: string, id: string, what: string, body: object = {}) =>
  http()
    .post(`/api/v1/studio/visual-revisions/${id}/${what}`)
    .set('Authorization', auth)
    .send(body);

describe('studio visuals', () => {
  it('shows 20 variants in both languages with the answer, for the author only', async () => {
    const { admin, topicId } = await setup();
    const res = await check(admin.auth, topicId, {
      handoffVersion: 2,
      asset: triangle(),
      variants: 20,
    }).expect(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.variants).toHaveLength(20);
    const v = res.body.variants[3];
    const { b, h } = v.params;
    expect(Number(v.answer)).toBe((Number(b) * Number(h)) / 2);
    expect(v.views['uz-Latn'].prompt).toBe(`Asosi ${b} sm, balandligi ${h} sm. Yuzini toping.`);
    expect(v.views.ru.prompt).toContain(`Основание ${b} см`);
    expect(v.views.ru.config.base).toBe(Number(b));
    // The picture view carries no answer.
    expect(JSON.stringify(v.views)).not.toContain('"expectedAnswer"');
    const student = await userWith(['student']);
    await check(student.auth, topicId, { handoffVersion: 2, asset: triangle() }).expect(403);
  });

  it('reports problems with a pointer and saves nothing', async () => {
    const { admin, topicId } = await setup();
    const bad = triangle({ responseSpec: { type: 'numeric', expr: 'b * h', unit: 'cm2' } });
    const res = await check(admin.auth, topicId, { handoffVersion: 2, asset: bad }).expect(200);
    expect(res.body.ok).toBe(false);
    expect(res.body.issues[0].code).toBe('BINDING_ANSWER_MISMATCH');
    expect(res.body.variants).toEqual([]);
    await save(admin.auth, topicId, { handoffVersion: 2, asset: bad }).expect(422);
    expect(await t.db.selectFrom('visual_assets').select('id').execute()).toHaveLength(0);
  });

  it('saves a draft, round-trips it through the editor, and keeps it idempotent', async () => {
    const { admin, topicId } = await setup();
    const input = { handoffVersion: 2, asset: triangle() };
    const first = await save(admin.auth, topicId, input).expect(201);
    expect(first.body).toMatchObject({ action: 'create', revisionNo: 1, status: 'draft' });
    const detail = await http()
      .get(`/api/v1/studio/visual-revisions/${first.body.revisionId}`)
      .set('Authorization', admin.auth)
      .expect(200);
    expect(detail.body.handoffVersion).toBe(2);
    // What the editor shows saves back to the same revision without change.
    const again = await save(admin.auth, topicId, {
      handoffVersion: detail.body.handoffVersion,
      asset: detail.body.asset,
    }).expect(201);
    expect(again.body).toMatchObject({ action: 'noop', revisionId: first.body.revisionId });
    const edited = triangle({ config: { ...triangle().config, base: 10 } });
    const second = await save(admin.auth, topicId, { handoffVersion: 2, asset: edited }).expect(
      201,
    );
    expect(second.body).toMatchObject({
      action: 'update_draft',
      revisionId: first.body.revisionId,
    });
  });

  it('needs a second reviewer before publishing', async () => {
    const { admin, topicId } = await setup();
    const author = await userWith(['author']);
    const reviewer = await userWith(['reviewer']);
    const saved = await save(author.auth, topicId, { handoffVersion: 2, asset: triangle() }).expect(
      201,
    );
    const id = saved.body.revisionId as string;
    // Not reviewed yet: no publishing.
    await act(admin.auth, id, 'publish').expect(409);
    await act(author.auth, id, 'submit').expect(200);
    // An edit while in review is refused.
    await save(author.auth, topicId, {
      handoffVersion: 2,
      asset: triangle({ config: { ...triangle().config, base: 10 } }),
    }).expect(409);
    await act(author.auth, id, 'review', { decision: 'approved' }).expect(403);
    await act(reviewer.auth, id, 'review', {
      decision: 'changes_requested',
      comment: 'ok?',
    }).expect(200);
    await act(author.auth, id, 'submit').expect(200);
    await act(reviewer.auth, id, 'review', { decision: 'approved' }).expect(200);
    // Publishing needs content:publish.
    await act(author.auth, id, 'publish').expect(403);
    await act(admin.auth, id, 'publish').expect(200);
    const rev = await t.db
      .selectFrom('visual_asset_revisions')
      .select('status')
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    expect(rev.status).toBe('published');
    // Changing a published exercise makes a new revision, not an edit.
    const next = await save(author.auth, topicId, {
      handoffVersion: 2,
      asset: triangle({ config: { ...triangle().config, base: 10 } }),
    }).expect(201);
    expect(next.body).toMatchObject({ action: 'new_revision', revisionNo: 2, status: 'draft' });
  });

  it('lets an admin approve their own revision while adminSelfReview is on', async () => {
    const { admin, topicId } = await setup();
    const saved = await save(admin.auth, topicId, { handoffVersion: 2, asset: triangle() }).expect(
      201,
    );
    const id = saved.body.revisionId as string;
    await act(admin.auth, id, 'submit').expect(200);
    const rules = t.app.get<AppConfig>(BUSINESS_RULES).content;
    expect(rules.adminSelfReview).toBe(true);
    await act(admin.auth, id, 'review', { decision: 'approved' }).expect(200);
    await act(admin.auth, id, 'publish').expect(200);
  });
});
