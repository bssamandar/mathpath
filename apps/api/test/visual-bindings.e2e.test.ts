/**
 * Handoff 2: a picture bound to a generated question, from the sidecar check
 * to the question a learner is given.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AppConfig } from '@mathpath/config';
import { newId, type Role } from '@mathpath/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AttemptsService } from '../src/assessment/attempts.service';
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
const bi = (a: string) => ({ 'uz-Latn': a, ru: `${a} (ru)` });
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

/** An object without the keys set to undefined, as a parsed JSON file would be. */
const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

const bound = (extra: object = {}) =>
  clean({
    externalRef: 'frac-add-picture',
    topicSlug: 'adding-like-fractions',
    component: 'fraction_model',
    placement: 'question_visual',
    prompt: bi('Rasm'),
    mode: 'display',
    questionRef: 'g5-frac-add-like-001',
    config: { shape: 'circle', parts: 8, target: [3, 8] },
    bindings: [
      { path: '/parts', expr: 'd' },
      { path: '/target/0', expr: 'a + b' },
      { path: '/target/1', expr: 'd' },
    ],
    ...extra,
  });
const sidecar = (version: 1 | 2, assets: object[]) => ({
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
  await importChapter(services, actor, file!, { publishQuestions: true });
  await t.db.updateTable('topics').set({ is_free: true }).execute();
  // Open the lesson to learners the way publishing would.
  await t.db.updateTable('courses').set({ status: 'published' }).execute();
  await t.db.updateTable('chapters').set({ status: 'published' }).execute();
  for (const v of await t.db.selectFrom('topic_versions').select(['id', 'topic_id']).execute()) {
    await t.db
      .updateTable('topic_versions')
      .set({ status: 'published', published_at: new Date() })
      .where('id', '=', v.id)
      .execute();
    await t.db
      .updateTable('topics')
      .set({ published_version_id: v.id })
      .where('id', '=', v.topic_id)
      .execute();
  }
  return {
    admin,
    actor,
    file: file!,
    topicId: (
      await t.db
        .selectFrom('topics')
        .select('id')
        .where('slug', '=', 'adding-like-fractions')
        .executeTakeFirstOrThrow()
    ).id,
  };
}

const errors = (file: Awaited<ReturnType<typeof setup>>['file'], doc: object) =>
  checkSidecar(doc, 's.json', file).issues.filter((i) => i.severity === 'error');

describe('handoff 2 check', () => {
  it('accepts a bound picture and refuses an unbound one on a changing question', async () => {
    const { file } = await setup();
    expect(errors(file, sidecar(2, [bound()]))).toEqual([]);
    expect(errors(file, sidecar(2, [bound({ bindings: undefined })])).map((e) => e.code)).toEqual([
      'FIXED_VISUAL_ON_DYNAMIC_QUESTION',
    ]);
    // handoff 1 never had bindings, so the field is unknown there
    expect(errors(file, sidecar(1, [bound()])).map((e) => e.code)).toContain('UNKNOWN_FIELD');
  });

  it('names the broken binding and the generated question it breaks on', async () => {
    const { file } = await setup();
    const codes = (bindings: object[]) =>
      errors(file, sidecar(2, [bound({ bindings })])).map((e) => e.code);
    expect(codes([{ path: '/shape', expr: 'd' }])).toContain('BINDING_PATH');
    expect(codes([{ path: '/parts', expr: 'zz' }])).toContain('BINDING_UNKNOWN_VARIABLE');
    expect(
      codes([
        { path: '/parts', expr: 'd' },
        { path: '/parts', expr: 'a' },
      ]),
    ).toContain('BINDING_DUPLICATE');
    const bad = errors(
      file,
      sidecar(2, [
        bound({
          bindings: [
            { path: '/parts', expr: 'd' },
            { path: '/target/0', expr: 'a + b + d' },
            { path: '/target/1', expr: 'd' },
          ],
        }),
      ]),
    );
    expect(bad[0]).toMatchObject({ code: 'BINDING_INSTANCE_INVALID' });
    expect(bad[0]!.message).toMatch(/v2-0/);
    expect(codes([{ path: '/parts', expr: 'd / (a - a)' }])).toContain('BINDING_INSTANCE_INVALID');
  });

  it('refuses bindings where there is nothing for them to follow', async () => {
    const { file } = await setup();
    const scene = bound({
      externalRef: 'frac-scene',
      placement: 'video_visual',
      questionRef: undefined,
      sceneStartSecond: 0,
    });
    expect(errors(file, sidecar(2, [scene])).map((e) => e.code)).toContain('BINDINGS_NOT_ALLOWED');
    const activity = bound({
      externalRef: 'frac-activity',
      placement: 'topic_activity',
      mode: 'explore',
      questionRef: undefined,
    });
    expect(errors(file, sidecar(2, [activity])).map((e) => e.code)).toContain(
      'BINDINGS_NEED_GENERATOR',
    );
  });

  it('accepts the shipped handoff 2 example', async () => {
    const { file } = await setup();
    const check = checkSidecar(
      read('bound-question.visual.json'),
      'bound-question.visual.json',
      file,
    );
    expect(check.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(check.assets[0]).toMatchObject({ handoffVersion: 2 });
  });

  it('keeps the hash of a handoff 1 asset, so old imports stay unchanged', async () => {
    const { file } = await setup();
    const doc = sidecar(1, [
      bound({
        bindings: undefined,
        questionRef: undefined,
        placement: 'topic_activity',
        mode: 'explore',
        externalRef: 'v1-asset-one',
      }),
    ]);
    const a = checkSidecar(doc, 's.json', file).assets[0]!;
    expect(a).toMatchObject({ handoffVersion: 1, bindings: null });
    const again = checkSidecar(doc, 's.json', file).assets[0]!;
    expect(again.hash).toBe(a.hash);
    const v2 = checkSidecar({ ...doc, handoffVersion: 2 }, 's.json', file).assets[0]!;
    expect(v2.hash).not.toBe(a.hash);
  });
});

describe('a bound picture in a learner question', () => {
  async function published() {
    const ctx = await setup();
    const check = checkSidecar(sidecar(2, [bound()]), 's.json', ctx.file);
    expect(check.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const plan = await planVisualImport(t.db, check);
    await applyVisualImport(t.db, t.app.get(AuditService), ctx.actor, check, plan);
    const rev = await t.db
      .selectFrom('visual_asset_revisions')
      .selectAll()
      .executeTakeFirstOrThrow();
    expect(rev).toMatchObject({ handoff_version: 2, placement: 'question_visual' });
    await http()
      .post(`/api/v1/studio/visual-revisions/${rev.id}/publish`)
      .set('Authorization', ctx.admin.auth)
      .expect(200);
    return ctx;
  }
  const turnOn = (enabled: boolean) => {
    const content = t.app.get<AppConfig>(BUSINESS_RULES).content;
    (t.app.get(AttemptsService) as unknown as { rules: unknown }).rules = {
      ...t.app.get<AppConfig>(BUSINESS_RULES),
      content: { ...content, interactive: { ...content.interactive, enabled } },
    };
  };

  it('is drawn from the very numbers of that question, and only with the feature on', async () => {
    const { topicId } = await published();
    const student = await userWith(['student']);
    const started = await http()
      .post('/api/v1/attempts')
      .set('Authorization', student.auth)
      .send({ type: 'practice', topicId })
      .expect(201);
    const itemAt = async (position: number) =>
      (
        await http()
          .get(`/api/v1/attempts/${started.body.id}/items/${position}`)
          .set('Authorization', student.auth)
          .expect(200)
      ).body;

    turnOn(false);
    expect((await itemAt(1)).visual).toBeUndefined();

    turnOn(true);
    const rows = await t.db
      .selectFrom('attempt_items')
      .select(['position', 'params', 'template_version_id'])
      .orderBy('position')
      .execute();
    const drawn = new Set<number>();
    for (const row of rows) {
      const view = await itemAt(row.position);
      const { a, b, d } = row.params as Record<string, string>;
      if (view.visual) {
        drawn.add(row.position);
        expect(view.visual).toMatchObject({
          component: 'fraction_model',
          mode: 'display',
          caption: 'Rasm',
          config: { shape: 'circle', parts: Number(d), target: [Number(a) + Number(b), Number(d)] },
        });
        // the stem shows the same numbers the picture was drawn from
        expect(view.stem).toContain(`\\frac{${a}}{${d}}`);
      }
    }
    expect(drawn.size).toBeGreaterThan(0);
  });
});
