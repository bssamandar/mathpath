/**
 * Test data for the learner-side exercise tests: one topic per component,
 * built from the generated samples in docs/contracts/examples/components (so
 * the tests follow the same files content authors copy), plus four topics for
 * the answer types the samples do not show (a generated task, a choice, an
 * ordering and a slider explorer).
 *
 * Sorting, matching and constructing are `explore` in the samples: the server
 * still grades them, from the key in their own config.
 *
 * Publishing goes straight to the database: the review and publish screens are
 * covered by studio.visuals.spec.ts, and here only the learner side matters.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import pg from 'pg';
import {
  grantRole,
  importContent,
  newPhone,
  passDevCaptcha,
  signUpParent,
  WEB_URL,
} from './helpers';

/** Where the setup project leaves the topic ids for the viewport projects. */
// Kept next to the tests (git-ignored), not in a shared temp directory.
export const ACTIVITIES_STATE = fileURLToPath(new URL('./.activities/state.json', import.meta.url));

const samples = fileURLToPath(new URL('../../docs/contracts/examples/components', import.meta.url));
const examples = fileURLToPath(new URL('../../docs/guides/examples', import.meta.url));

export const CHAPTER = 'e2e-components';
const TRACK = 'e2e-activities';
const COURSE = 'e2e-grade-5';

type Text = Record<string, string>;
export interface Asset {
  externalRef: string;
  topicSlug: string;
  component: string;
  placement: string;
  mode: string;
  prompt: Text;
  config: Record<string, unknown>;
  expectedAnswer?: { value: number | string; unit?: string };
  [key: string]: unknown;
}

const bi = (uz: string, ru = uz): Text => ({ 'uz-Latn': uz, ru });
const slugOf = (component: string) => `c-${component.replaceAll('_', '-')}`;

/** Every component sample, one per topic. */
export function componentAssets(): Asset[] {
  return readdirSync(samples)
    .filter((f) => f.endsWith('.visual.json'))
    .sort()
    .map((f) => {
      const a = (JSON.parse(readFileSync(join(samples, f), 'utf8')) as { assets: Asset[] })
        .assets[0]!;
      return {
        ...a,
        externalRef: `e2e-${slugOf(a.component)}`,
        topicSlug: slugOf(a.component),
      };
    });
}

/** The answer types the component samples do not cover. */
export function extraAssets(): Asset[] {
  const generated = (
    JSON.parse(readFileSync(join(examples, 'generated-triangle.visual.json'), 'utf8')) as {
      assets: Asset[];
    }
  ).assets[0]!;
  return [
    { ...generated, externalRef: 'e2e-generated', topicSlug: 'x-generated' },
    {
      externalRef: 'e2e-choice',
      topicSlug: 'x-choice',
      component: 'place_value',
      placement: 'topic_activity',
      mode: 'answer',
      prompt: bi('Mingliklar xonasida qaysi raqam turibdi?', 'Какая цифра в разряде тысяч?'),
      config: { number: 7004035, showExpanded: false },
      responseSpec: {
        type: 'single_choice',
        options: [
          { id: 'zero', text: bi('0'), correct: false },
          { id: 'four', text: bi('4'), correct: true },
          { id: 'seven', text: bi('7'), correct: false },
        ],
      },
    },
    {
      externalRef: 'e2e-order',
      topicSlug: 'x-order',
      component: 'number_line',
      placement: 'topic_activity',
      mode: 'answer',
      prompt: bi('Sonlarni o‘sish tartibida joylang.', 'Расставьте числа по возрастанию.'),
      config: { min: 0, max: 12, ticks: 12 },
      responseSpec: {
        type: 'ordering',
        items: [
          { id: 'two', text: bi('2') },
          { id: 'five', text: bi('5') },
          { id: 'nine', text: bi('9') },
          { id: 'twelve', text: bi('12') },
        ],
      },
    },
    {
      externalRef: 'e2e-explore',
      topicSlug: 'x-explore',
      component: 'triangle_area',
      placement: 'topic_activity',
      mode: 'explore',
      prompt: bi('Asos va balandlikni o‘zgartiring.', 'Меняйте основание и высоту.'),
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
          { name: 'b', label: bi('Asos', 'Основание'), min: 3, max: 12, step: 1, initial: 6 },
          { name: 'h', label: bi('Balandlik', 'Высота'), min: 2, max: 10, step: 2, initial: 4 },
        ],
        readouts: [{ label: bi('Yuza', 'Площадь'), expr: 'b * h / 2', unit: 'cm2', decimals: 1 }],
      },
      bindings: [
        { path: '/base', expr: 'b' },
        { path: '/height', expr: 'h' },
      ],
    },
  ];
}

/** Writes the chapter file and its sidecar to `dir`; returns their paths. */
export function writeFixture(dir: string): { chapter: string; visual: string } {
  mkdirSync(dir, { recursive: true });
  const assets = [...componentAssets(), ...extraAssets()];
  const chapterFile = {
    schemaVersion: 1,
    track: { slug: TRACK, title: bi('E2E mashqlar', 'E2E упражнения') },
    course: { slug: COURSE, grade: 5, title: bi('E2E 5-sinf', 'E2E 5 класс') },
    chapter: { slug: CHAPTER, title: bi('Komponentlar', 'Компоненты') },
    topics: assets.map((a) => ({
      slug: a.topicSlug,
      title: bi(`Mashq: ${a.topicSlug}`, `Упражнение: ${a.topicSlug}`),
      isFree: true,
      steps: [{ type: 'mastery_test' }],
    })),
  };
  const sidecar = {
    handoffVersion: 2,
    trackSlug: TRACK,
    courseSlug: COURSE,
    chapterSlug: CHAPTER,
    assets,
  };
  const chapter = join(dir, 'e2e-components.json');
  const visual = join(dir, 'e2e-components.visual.json');
  writeFileSync(chapter, JSON.stringify(chapterFile, null, 2));
  writeFileSync(visual, JSON.stringify(sidecar, null, 2));
  return { chapter, visual };
}

/**
 * Publishes the imported fixture: course, chapter, each topic's newest version
 * and every exercise's newest revision. Test-only shortcut (see the top).
 */
export async function publishFixture(): Promise<Record<string, string>> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('BEGIN');
    const ch = await client.query(
      `UPDATE chapters SET status = 'published' WHERE slug = $1 RETURNING id, course_id`,
      [CHAPTER],
    );
    if (ch.rowCount !== 1) throw new Error('fixture chapter was not imported');
    const { id: chapterId, course_id: courseId } = ch.rows[0];
    await client.query(`UPDATE courses SET status = 'published' WHERE id = $1`, [courseId]);
    await client.query(
      `UPDATE topic_versions v SET status = 'published', published_at = now()
       FROM topics t
       WHERE v.topic_id = t.id AND t.chapter_id = $1 AND t.published_version_id IS NULL
         AND v.version_no = (SELECT max(version_no) FROM topic_versions WHERE topic_id = t.id)`,
      [chapterId],
    );
    await client.query(
      `UPDATE topics t SET published_version_id = v.id, is_free = true
       FROM topic_versions v
       WHERE v.topic_id = t.id AND v.status = 'published' AND t.chapter_id = $1`,
      [chapterId],
    );
    await client.query(
      `UPDATE visual_asset_revisions r SET status = 'published', published_at = now()
       FROM visual_assets a JOIN topics t ON t.id = a.topic_id
       WHERE r.asset_id = a.id AND t.chapter_id = $1 AND r.status <> 'published'
         AND r.revision_no = (SELECT max(revision_no) FROM visual_asset_revisions
                              WHERE asset_id = a.id)`,
      [chapterId],
    );
    const topics = await client.query(`SELECT id, slug FROM topics WHERE chapter_id = $1`, [
      chapterId,
    ]);
    await client.query('COMMIT');
    return Object.fromEntries(topics.rows.map((r) => [r.slug as string, r.id as string]));
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    await client.end();
  }
}

/**
 * A new admin imports the fixture with the real CLI (a second run changes
 * nothing), then it is published. Returns topic ids by slug.
 */
export async function prepareActivities(browser: Browser): Promise<Record<string, string>> {
  const admin = newPhone();
  const context = await browser.newContext();
  await signUpParent(await context.newPage(), admin, 'activities-admin-2026', 'Admin');
  await context.close();
  await grantRole(admin, 'admin');
  // A fresh private directory (mode 0700) for the generated files.
  const files = writeFixture(mkdtempSync(join(tmpdir(), 'mathpath-e2e-')));
  importContent(admin, [files.chapter, '--visual', files.visual]);
  return publishFixture();
}

/**
 * A new learner on `page`: signs up, gets the student role and signs in again
 * (roles travel in the session). Returns the phone number.
 */
export async function newLearner(page: Page): Promise<string> {
  const phone = newPhone();
  const password = 'activities-learner-2026';
  await signUpParent(page, phone, password, 'Aziz');
  await grantRole(phone, 'student');
  await page.context().clearCookies();
  await page.goto(`${WEB_URL}/login`);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill(password);
  await passDevCaptcha(page);
  await page.getByRole('button', { name: 'Kirish' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  return phone;
}

/** The learner's progress state on a topic, or null before any. */
export async function progressState(phone: string, topicId: string): Promise<string | null> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const r = await client.query(
      `SELECT p.state FROM topic_progress p JOIN users u ON u.id = p.user_id
       WHERE u.phone_e164 = $1 AND p.topic_id = $2`,
      [`+998${phone}`, topicId],
    );
    return (r.rows[0]?.state as string | undefined) ?? null;
  } finally {
    await client.end();
  }
}

export { slugOf };
