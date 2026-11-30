/**
 * Building the catalogue in the studio: tracks, courses, chapters and topics.
 * Authors create (drafts, invisible to learners); publishers publish, rename
 * and make topics free (C-18), and every change is audited.
 */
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

/** A user with the given roles and a bearer token; staff sessions have passed 2FA. */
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
  const session = await sessions.elevate(started.sessionId);
  return { id, auth: `Bearer ${session.accessToken}` };
}

const post = (path: string, auth: string, body: object) =>
  http().post(`/api/v1/studio/${path}`).set('Authorization', auth).send(body);
const patch = (path: string, auth: string, body: object) =>
  http().patch(`/api/v1/studio/${path}`).set('Authorization', auth).send(body);

describe('catalogue structure in the studio', () => {
  it('builds a course from an empty database to the learner catalogue', async () => {
    const admin = await userWith(['admin']);
    const author = await userWith(['author']);

    const track = await post('tracks', admin.auth, {
      slug: 'school',
      title: { 'uz-Latn': 'Maktab', ru: 'Школа' },
    }).expect(201);
    // A track with no published course stays out of the catalogue.
    expect((await http().get('/api/v1/tracks').expect(200)).body.items).toEqual([]);

    const course = await post('courses', author.auth, {
      trackId: track.body.id,
      slug: 'grade-6',
      grade: 6,
      title: { 'uz-Latn': '6-sinf' },
    }).expect(201);
    const chapter = await post('chapters', author.auth, {
      courseId: course.body.id,
      slug: 'decimals',
      title: { 'uz-Latn': 'O‘nli kasrlar' },
    }).expect(201);
    const topic = await post('topics', author.auth, {
      chapterId: chapter.body.id,
      slug: 'reading-decimals',
      title: { 'uz-Latn': 'O‘nli kasrni o‘qish' },
    }).expect(201);
    expect(topic.body).toMatchObject({ slug: 'reading-decimals' });

    // The topic starts with a titled first draft, ready for the editor.
    const version = await http()
      .get(`/api/v1/studio/topic-versions/${topic.body.versionId}`)
      .set('Authorization', author.auth)
      .expect(200);
    expect(version.body).toMatchObject({
      topicId: topic.body.id,
      versionNo: 1,
      status: 'draft',
      title: { 'uz-Latn': 'O‘nli kasrni o‘qish' },
    });

    const tree = await http()
      .get('/api/v1/studio/tree')
      .set('Authorization', author.auth)
      .expect(200);
    expect(tree.body.tracks[0]).toMatchObject({ slug: 'school', isActive: true });
    expect(tree.body.tracks[0].courses[0]).toMatchObject({ status: 'draft', grade: 6 });
    expect(tree.body.tracks[0].courses[0].chapters[0].topics[0]).toMatchObject({
      id: topic.body.id,
      latest: { versionNo: 1, status: 'draft' },
    });

    // Authors cannot publish structure; publishers can.
    await patch(`courses/${course.body.id}`, author.auth, { status: 'published' }).expect(403);
    await patch(`courses/${course.body.id}`, admin.auth, { status: 'published' }).expect(200);
    await patch(`chapters/${chapter.body.id}`, admin.auth, { status: 'published' }).expect(200);
    await patch(`topics/${topic.body.id}`, admin.auth, { isFree: true }).expect(200);

    const catalogue = await http().get('/api/v1/tracks').expect(200);
    expect(catalogue.body.items[0].courses[0]).toMatchObject({ title: '6-sinf', grade: 6 });

    const actions = await t.db
      .selectFrom('audit_log')
      .select('action')
      .where('action', 'like', 'content.%')
      .execute();
    expect(actions.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'content.track_create',
        'content.course_create',
        'content.chapter_create',
        'content.topic_create',
        'content.draft_create',
        'content.course_update',
        'content.chapter_update',
        'content.topic_update',
      ]),
    );
    expect(await verifyAuditChain(t.db)).toMatchObject({ ok: true });
  });

  it('keeps new items in creation order', async () => {
    const admin = await userWith(['admin']);
    const track = await post('tracks', admin.auth, {
      slug: 'school',
      title: { 'uz-Latn': 'Maktab' },
    }).expect(201);
    for (const grade of [5, 6, 7]) {
      await post('courses', admin.auth, {
        trackId: track.body.id,
        slug: `grade-${grade}`,
        grade,
        title: { 'uz-Latn': `${grade}-sinf` },
      }).expect(201);
    }
    const courses = await t.db
      .selectFrom('courses')
      .select(['slug', 'sort'])
      .orderBy('sort')
      .execute();
    expect(courses).toEqual([
      { slug: 'grade-5', sort: 0 },
      { slug: 'grade-6', sort: 1 },
      { slug: 'grade-7', sort: 2 },
    ]);
  });

  it('refuses a taken slug, a missing parent and a title without Uzbek text', async () => {
    const admin = await userWith(['admin']);
    const track = await post('tracks', admin.auth, {
      slug: 'school',
      title: { 'uz-Latn': 'Maktab' },
    }).expect(201);
    const taken = await post('tracks', admin.auth, {
      slug: 'school',
      title: { 'uz-Latn': 'Yana' },
    }).expect(409);
    expect(taken.body.code).toBe('SLUG_TAKEN');

    const orphan = await post('chapters', admin.auth, {
      courseId: newId(),
      slug: 'lost',
      title: { 'uz-Latn': 'Yo‘qolgan' },
    }).expect(404);
    expect(orphan.body.code).toBe('COURSE_NOT_FOUND');

    await post('courses', admin.auth, {
      trackId: track.body.id,
      slug: 'grade-5',
      title: { ru: '5 класс' },
    }).expect(400);
    await post('courses', admin.auth, {
      trackId: track.body.id,
      slug: 'Grade 5',
      title: { 'uz-Latn': '5-sinf' },
    }).expect(400);
    await patch(`tracks/${track.body.id}`, admin.auth, {}).expect(422);
    await patch(`tracks/${newId()}`, admin.auth, { isActive: false }).expect(404);
  });

  it('leaves tracks to publishers and keeps learners out', async () => {
    const author = await userWith(['author']);
    await post('tracks', author.auth, { slug: 'school', title: { 'uz-Latn': 'Maktab' } }).expect(
      403,
    );
    const parent = await userWith(['parent']);
    await post('courses', parent.auth, {
      trackId: newId(),
      slug: 'grade-5',
      title: { 'uz-Latn': '5-sinf' },
    }).expect(403);
  });
});
