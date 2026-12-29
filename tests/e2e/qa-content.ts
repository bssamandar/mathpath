/**
 * The independent QA re-check (Codex QA, 2026-12-08) on real reviewed content:
 * chapters 1 and 4 from QA_CONTENT_DIR are checked, dry-run, imported, imported
 * again (must change nothing) with the real CLI into the local disposable
 * database, then published with the same test-only shortcut as the exercise
 * fixture. Never point this at a shared or production database.
 *
 * QA_CONTENT_DIR holds mathpath-grade5-ch01-reviewed/ and
 * mathpath-grade5-ch04-reviewed/ as delivered; QA_IMPORT_LOG receives every
 * CLI run with its exit code.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser } from '@playwright/test';
import pg from 'pg';
import { grantRole, newPhone, signUpParent } from './helpers';

export const QA_STATE = fileURLToPath(new URL('./.activities/qa-state.json', import.meta.url));
const DIR = process.env.QA_CONTENT_DIR ?? '';
// Default next to the state file (git-ignored), not a fixed name in the shared temp dir.
const LOG =
  process.env.QA_IMPORT_LOG ??
  fileURLToPath(new URL('./.activities/qa-importer.log', import.meta.url));
export const CH01 = join(DIR, 'mathpath-grade5-ch01-reviewed');
export const CH04 = join(DIR, 'mathpath-grade5-ch04-reviewed');
const files = {
  ch01: join(CH01, '01-natural-numbers.json'),
  ch01v: join(CH01, '01-natural-numbers.visual.json'),
  ch04: join(CH04, '04-triangle-area.json'),
  ch04v: join(CH04, '04-triangle-area.visual.json'),
  ch04m: join(CH04, 'assets', 'assets-index.json'),
};
export const CHAPTERS = ['natural-numbers', 'triangle-area'];

function cli(label: string, args: string[], allowFail = false): string {
  const bin = fileURLToPath(new URL('../../apps/api/dist/cli/import-content.js', import.meta.url));
  const out = spawnSync('node', [bin, ...args], { env: process.env, encoding: 'utf8' });
  const shown = args.map((a) => a.replace(DIR, '<QA_CONTENT_DIR>')).join(' ');
  appendFileSync(
    LOG,
    `\n### ${label}\n$ node apps/api/dist/cli/import-content.js ${shown}\nexit ${out.status}\n${out.stderr}${out.stdout}`,
  );
  if (out.status !== 0 && !allowFail) throw new Error(`${label} failed:\n${out.stderr}`);
  return out.stderr + out.stdout;
}

/** Row counts and a content fingerprint of the tables an import may touch. */
export async function snapshot(): Promise<Record<string, string>> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const out: Record<string, string> = {};
    for (const [name, sql] of Object.entries({
      topic_versions: `SELECT count(*) || ':' || md5(string_agg(id || updated_at::text || md5(steps::text), ',' ORDER BY id)) FROM topic_versions`,
      question_templates: `SELECT count(*) || ':' || md5(coalesce(string_agg(id || coalesce(external_ref, ''), ',' ORDER BY id), '')) FROM question_templates`,
      question_template_versions: `SELECT count(*)::text FROM question_template_versions`,
      visual_assets: `SELECT count(*)::text FROM visual_assets`,
      visual_asset_revisions: `SELECT count(*) || ':' || md5(coalesce(string_agg(id || status, ',' ORDER BY id), '')) FROM visual_asset_revisions`,
      media_assets: `SELECT count(*)::text FROM media_assets`,
      media_links: `SELECT count(*)::text FROM media_links`,
      audit_log: `SELECT count(*)::text FROM audit_log`,
    })) {
      out[name] = String(Object.values((await client.query(sql)).rows[0] as object)[0]);
    }
    return out;
  } finally {
    await client.end();
  }
}

/** Publishes the two imported chapters (test-only shortcut, local database only). */
async function publishChapters(): Promise<{
  topics: Record<string, string>;
  revisions: Record<string, string>;
}> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('BEGIN');
    const ch = await client.query(
      `UPDATE chapters SET status = 'published' WHERE slug = ANY($1) RETURNING id, course_id`,
      [CHAPTERS],
    );
    if (ch.rowCount !== 2) throw new Error('chapters were not imported');
    const ids = ch.rows.map((r) => r.id as string);
    await client.query(`UPDATE courses SET status = 'published' WHERE id = ANY($1)`, [
      ch.rows.map((r) => r.course_id),
    ]);
    await client.query(
      `UPDATE topic_versions v SET status = 'published', published_at = now()
       FROM topics t
       WHERE v.topic_id = t.id AND t.chapter_id = ANY($1) AND t.published_version_id IS NULL
         AND v.version_no = (SELECT max(version_no) FROM topic_versions WHERE topic_id = t.id)`,
      [ids],
    );
    await client.query(
      `UPDATE topics t SET published_version_id = v.id, is_free = true
       FROM topic_versions v
       WHERE v.topic_id = t.id AND v.status = 'published' AND t.chapter_id = ANY($1)`,
      [ids],
    );
    await client.query(
      `UPDATE visual_asset_revisions r SET status = 'published', published_at = now()
       FROM visual_assets a JOIN topics t ON t.id = a.topic_id
       WHERE r.asset_id = a.id AND t.chapter_id = ANY($1) AND r.status <> 'published'
         AND r.revision_no = (SELECT max(revision_no) FROM visual_asset_revisions
                              WHERE asset_id = a.id)`,
      [ids],
    );
    const topics = await client.query(`SELECT id, slug FROM topics WHERE chapter_id = ANY($1)`, [
      ids,
    ]);
    const revs = await client.query(
      `SELECT r.id, a.external_ref FROM visual_asset_revisions r JOIN visual_assets a ON a.id = r.asset_id
       JOIN topics t ON t.id = a.topic_id WHERE t.chapter_id = ANY($1) AND r.status = 'published'`,
      [ids],
    );
    await client.query('COMMIT');
    return {
      topics: Object.fromEntries(topics.rows.map((r) => [r.slug as string, r.id as string])),
      revisions: Object.fromEntries(
        revs.rows.map((r) => [r.external_ref as string, r.id as string]),
      ),
    };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    await client.end();
  }
}

export async function prepareQa(browser: Browser): Promise<void> {
  if (!DIR) throw new Error('QA_CONTENT_DIR is not set');
  mkdirSync(dirname(LOG), { recursive: true });
  writeFileSync(LOG, `QA importer run ${new Date().toISOString()} (local disposable database)\n`);
  const admin = newPhone();
  const context = await browser.newContext();
  await signUpParent(await context.newPage(), admin, 'qa-admin-2026-secret', 'Admin');
  await context.close();
  await grantRole(admin, 'admin');
  const actor = ['--actor', `+998${admin}`];

  cli('check chapter 1 (no database)', ['--check', files.ch01, '--visual', files.ch01v]);
  cli('check chapter 4 with pictures (no database)', [
    '--check',
    files.ch04,
    '--visual',
    files.ch04v,
    '--media',
    files.ch04m,
  ]);
  const before = await snapshot();
  cli('dry run chapter 1', [...actor, '--dry-run', files.ch01, '--visual', files.ch01v]);
  cli('dry run chapter 4', [
    ...actor,
    '--dry-run',
    files.ch04,
    '--visual',
    files.ch04v,
    '--media',
    files.ch04m,
  ]);
  const afterDry = await snapshot();
  cli('import chapter 1', [...actor, '--publish-questions', files.ch01, '--visual', files.ch01v]);
  cli('import chapter 4', [
    ...actor,
    '--publish-questions',
    files.ch04,
    '--visual',
    files.ch04v,
    '--media',
    files.ch04m,
  ]);
  const afterImport = await snapshot();
  cli('import chapter 1 again', [
    ...actor,
    '--publish-questions',
    files.ch01,
    '--visual',
    files.ch01v,
  ]);
  cli('import chapter 4 again', [
    ...actor,
    '--publish-questions',
    files.ch04,
    '--visual',
    files.ch04v,
    '--media',
    files.ch04m,
  ]);
  const afterReimport = await snapshot();
  const published = await publishChapters();
  appendFileSync(
    LOG,
    `\n### database snapshots (counts and fingerprints)\n${JSON.stringify(
      { before, afterDry, afterImport, afterReimport },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    QA_STATE,
    JSON.stringify({ ...published, snapshots: { before, afterDry, afterImport, afterReimport } }),
  );
}
