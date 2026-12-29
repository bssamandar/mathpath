/**
 * Media import: the documented sample goes in, a second run changes nothing,
 * a changed file under the same reference is a conflict, nothing unknown is linked.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { newId, type Role } from '@mathpath/db';
import { MemoryObjectStore } from '@mathpath/media';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuditService } from '../src/audit/audit.service';
import { checkChapterFile, importChapter } from '../src/content/importer';
import { checkAssetsIndex, hasMediaErrors } from '../src/content/media/assets-index';
import { applyMediaImport, planMediaImport } from '../src/content/media/import';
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

const dir = resolve(__dirname, '../../../docs/guides/examples');
const json = (p: string) => JSON.parse(readFileSync(resolve(dir, p), 'utf8'));
const limits = { maxImageBytes: 1_000_000, maxImageSide: 4096, maxVideoBytes: 10_000_000 };
const read = (n: string) => {
  try {
    return readFileSync(resolve(dir, 'media', n));
  } catch {
    return null;
  }
};

async function setup() {
  const userId = newId();
  await t.db.insertInto('users').values({ id: userId, first_name: 'Admin' }).execute();
  await t.db.insertInto('user_roles').values({ user_id: userId, role: 'admin' }).execute();
  const questions = t.app.get(QuestionStudioService);
  const actor = { userId, roles: ['admin'] as Role[] };
  const { file } = checkChapterFile(json('sample-chapter.json'), questions);
  await importChapter(
    {
      db: t.db,
      structure: t.app.get(StructureService),
      studio: t.app.get(StudioService),
      questions,
    },
    actor,
    file!,
    { publishQuestions: false },
  );
  return { actor, chapter: file! };
}

describe('media import', () => {
  it('the documented sample passes the check', () => {
    const { file } = checkChapterFile(
      json('sample-chapter.json'),
      t.app.get(QuestionStudioService),
    );
    const check = checkAssetsIndex(json('media/assets-index.json'), read, limits, file);
    expect(check.issues).toEqual([]);
    expect(check.assets).toHaveLength(2);
  });

  it('imports, links, and repeats without changes', async () => {
    const { actor, chapter } = await setup();
    const store = new MemoryObjectStore();
    const audit = t.app.get(AuditService);
    const check = checkAssetsIndex(json('media/assets-index.json'), read, limits, chapter);

    const plan = await planMediaImport(t.db, check);
    expect(plan.issues).toEqual([]);
    expect(plan.items.map((i) => i.action)).toEqual(['create', 'create']);
    const first = await applyMediaImport(t.db, store, audit, actor, check);
    expect(first.created).toEqual(['fraction-bar-figure', 'fraction-bar-photo']);
    expect(first.linked).toBe(2);

    const rows = await t.db
      .selectFrom('media_assets')
      .selectAll()
      .orderBy('external_ref')
      .execute();
    expect(rows.map((r) => [r.external_ref, r.status, r.kind])).toEqual([
      ['fraction-bar-figure', 'ready', 'image'],
      ['fraction-bar-photo', 'ready', 'image'],
    ]);
    expect(await store.head(rows[0]!.source_key)).not.toBeNull();
    const links = await t.db.selectFrom('media_links').selectAll().execute();
    expect(links.map((l) => l.target_type).sort()).toEqual(['question', 'topic']);
    expect(links.every((l) => l.alt['uz-Latn'] && l.alt.ru)).toBe(true);

    const again = await planMediaImport(t.db, check);
    // the same file again: every link is there, so nothing is planned
    expect(again.items.map((i) => i.action)).toEqual(['noop', 'noop']);
    const second = await applyMediaImport(t.db, store, audit, actor, check);
    expect(second).toEqual({
      created: [],
      linked: 0,
      unchanged: ['fraction-bar-figure', 'fraction-bar-photo'],
    });
    expect(await t.db.selectFrom('media_assets').select('id').execute()).toHaveLength(2);
    expect(await t.db.selectFrom('media_links').select('id').execute()).toHaveLength(2);
  });

  it('refuses other bytes under the same reference and unknown topics', async () => {
    const { actor, chapter } = await setup();
    const store = new MemoryObjectStore();
    const audit = t.app.get(AuditService);
    const check = checkAssetsIndex(json('media/assets-index.json'), read, limits, chapter);
    await applyMediaImport(t.db, store, audit, actor, check);

    const changed = JSON.parse(JSON.stringify(json('media/assets-index.json')));
    const other = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="2" height="2"/></svg>',
    );
    const { createHash } = await import('node:crypto');
    changed.assets[0].sha256 = createHash('sha256').update(other).digest('hex');
    changed.assets[0].sizeBytes = other.length;
    const check2 = checkAssetsIndex(
      changed,
      (n) => (n === 'fraction-bar.svg' ? other : read(n)),
      limits,
      chapter,
    );
    const plan = await planMediaImport(t.db, check2);
    expect(hasMediaErrors(plan.issues)).toBe(true);
    expect(plan.issues[0]!.code).toBe('MEDIA_CONFLICT');

    const unknown = JSON.parse(JSON.stringify(json('media/assets-index.json')));
    unknown.assets[1].assetRef = 'another-photo';
    unknown.assets[1].links = [{ type: 'topic', topicSlug: 'no-such-topic' }];
    const check3 = checkAssetsIndex(unknown, read, limits, null);
    const plan3 = await planMediaImport(t.db, check3);
    expect(plan3.issues.map((i) => i.code)).toEqual(['TOPIC_NOT_IN_DATABASE']);
  });
});
