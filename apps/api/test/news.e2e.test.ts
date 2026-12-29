/** News on the home page: staff write, everyone reads only what is published. */
import { newId, type Role } from '@mathpath/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { verifyAuditChain } from '../src/audit/audit.service';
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

async function userWith(roles: Role[]): Promise<string> {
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
  return `Bearer ${(await sessions.elevate(started.sessionId)).accessToken}`;
}

const post = (auth: string, body: object) =>
  http().post('/api/v1/studio/news').set('Authorization', auth).send(body);
const patch = (auth: string, id: string, body: object) =>
  http().patch(`/api/v1/studio/news/${id}`).set('Authorization', auth).send(body);

describe('news', () => {
  it('shows only published posts, pinned first, in the reader language', async () => {
    const admin = await userWith(['admin']);
    const a = (
      await post(admin, {
        title: { 'uz-Latn': 'Birinchi', ru: 'Первая' },
        body: { 'uz-Latn': 'Matn', ru: 'Текст' },
      }).expect(201)
    ).body;
    const b = (await post(admin, { title: { 'uz-Latn': 'Ikkinchi' }, pinned: true }).expect(201))
      .body;
    const draft = (await post(admin, { title: { 'uz-Latn': 'Qoralama' } }).expect(201)).body;
    expect(draft.status).toBe('draft');
    expect((await http().get('/api/v1/news').expect(200)).body.items).toEqual([]);

    await patch(admin, a.id, { status: 'published' }).expect(200);
    await patch(admin, b.id, { status: 'published' }).expect(200);
    const ru = (await http().get('/api/v1/news?locale=ru').expect(200)).body.items;
    expect(ru.map((p: { title: string }) => p.title)).toEqual(['Ikkinchi', 'Первая']);
    expect(ru[0].pinned).toBe(true);
    expect(ru[1].body).toBe('Текст');

    await patch(admin, a.id, { status: 'archived' }).expect(200);
    expect((await http().get('/api/v1/news').expect(200)).body.items).toHaveLength(1);
    expect((await t.db.selectFrom('audit_log').select('id').execute()).length).toBeGreaterThan(2);
    expect((await verifyAuditChain(t.db)).ok).toBe(true);
  });

  it('keeps the first publish time when a post is published again', async () => {
    const admin = await userWith(['admin']);
    const p = (await post(admin, { title: { 'uz-Latn': 'Yangilik' } }).expect(201)).body;
    const first = (await patch(admin, p.id, { status: 'published' }).expect(200)).body;
    await patch(admin, p.id, { status: 'draft' }).expect(200);
    const again = (await patch(admin, p.id, { status: 'published' }).expect(200)).body;
    expect(again.publishedAt).toBe(first.publishedAt);
  });

  it('is for publishers only and needs the Uzbek title', async () => {
    const author = await userWith(['author']);
    await post(author, { title: { 'uz-Latn': 'X' } }).expect(403);
    await http()
      .post('/api/v1/studio/news')
      .send({ title: { 'uz-Latn': 'X' } })
      .expect(401);
    const admin = await userWith(['admin']);
    await post(admin, { title: { ru: 'Только русский' } }).expect(400);
    await post(admin, { title: { 'uz-Latn': 'X' }, surprise: 1 }).expect(400);
    await patch(admin, newId(), { pinned: true }).expect(404);
    await patch(admin, newId(), {}).expect(400);
  });
});
