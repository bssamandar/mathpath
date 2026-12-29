/// <reference lib="dom" />
/**
 * Re-check of the independent QA (Codex, 2026-12-08) on real reviewed
 * content (chapters 1 and 4, imported by qa.setup.ts into the local
 * disposable database), on the screen size of the project that runs it and in
 * Uzbek and Russian:
 *
 * - the 33 failed browser cases: F-04 (grouped digits), F-18 (place value
 *   answer not on the wire or screen), F-16/F-17 (chart value labels),
 *   F-44 (construction graded by shape, not area), F-45 (slider extremes fit);
 * - a learner's way through a lesson: theory, practice right and wrong with
 *   the solution, the attempt kept over a reload, the final test, exercises,
 *   progress, topic pictures; nothing the browser receives holds a key.
 *
 * With E2E_INTERACTIVE=off only the "feature off" test runs.
 */
import { readFileSync } from 'node:fs';
import {
  type Browser,
  expect,
  type Locator,
  type Page,
  test,
  type TestInfo,
} from '@playwright/test';
import pg from 'pg';
import { newLearner, progressState } from '../activities-fixture';
import { WEB_URL } from '../helpers';
import { QA_STATE } from '../qa-content';

type Locale = 'uz-Latn' | 'ru';
const ON = process.env.E2E_INTERACTIVE === 'on';
const T = {
  'uz-Latn': {
    next: 'Keyingisi',
    check: 'Tekshirish',
    start: /Mashqni boshlash|Davom ettirish/,
    continue: 'Davom ettirish',
    done: 'Tayyor. Barakalla!',
    wrong: /Unchalik emas/,
    correct: 'To‘g‘ri! Barakalla!',
    notQuite: /Yechimini birga ko‘ramiz|Hali emas/,
    gotIt: /Tushundim, keyingisi|Keyingisi/,
    activityStep: 'Interaktiv mashq',
    practiceStep: 'Mashq',
    masteryStep: 'Yakuniy test',
    mastery: /Testni boshlash|Avval mashq qiling/,
    point: (n: number) => `${n}-nuqta`,
  },
  ru: {
    next: 'Дальше',
    check: 'Проверить',
    start: /Начать тренировку|Продолжить/,
    continue: 'Продолжить',
    done: 'Готово. Молодец!',
    wrong: /Не совсем/,
    correct: 'Верно! Молодец!',
    notQuite: /Разберём решение|Пока не так/,
    gotIt: /Понятно, дальше|Дальше/,
    activityStep: 'Интерактивное задание',
    practiceStep: 'Практика',
    masteryStep: 'Итоговый тест',
    mastery: /Начать тест|Сначала потренируйтесь/,
    point: (n: number) => `Точка ${n}`,
  },
} as const;

const SECRETS = [
  'expectedAnswer',
  'responseSpec',
  'answerExpr',
  'correctOptionIds',
  'itemIds',
  'correctWhen',
  'tolerance',
  '"variables"',
  '"constraints"',
  '"bindings"',
  '"generator"',
  '"answer_key"',
  '"answerKey"',
];

interface State {
  topics: Record<string, string>;
  revisions: Record<string, string>;
}
let state: State;
test.beforeAll(() => {
  state = JSON.parse(readFileSync(QA_STATE, 'utf8')) as State;
});

async function learner(browser: Browser, info: TestInfo, locale: Locale) {
  const u = info.project.use;
  const context = await browser.newContext({
    viewport: u.viewport,
    userAgent: u.userAgent,
    deviceScaleFactor: u.deviceScaleFactor,
    isMobile: u.isMobile,
    hasTouch: u.hasTouch,
    locale: locale === 'ru' ? 'ru-RU' : 'uz-UZ',
    timezoneId: 'Asia/Tashkent',
  });
  const page = await context.newPage();
  const phone = await newLearner(page);
  await context.addCookies([{ name: 'mp_locale', value: locale, url: WEB_URL }]);
  const payloads: { url: string; body: string }[] = [];
  page.on('response', (r) => {
    if (!/\/api\/v1\//.test(r.url()) || /\/attempts?(\/|$|\?)/.test(r.url())) return;
    r.text().then(
      (body) => payloads.push({ url: r.url(), body }),
      () => {},
    );
  });
  return { page, phone, payloads };
}

/** Opens a topic and moves to the first step whose name matches. */
async function openStep(page: Page, topic: string, stepName: string): Promise<void> {
  await page.goto(`${WEB_URL}/learn/${state.topics[topic]}`);
  const hint = page.locator('p.hint').filter({ hasText: '·' }).first();
  await expect(hint).toBeVisible();
  for (let i = 0; i < 12; i += 1) {
    if (((await hint.textContent()) ?? '').trim().endsWith(stepName)) return;
    await page.locator('.lesson-nav').getByRole('button').last().click();
  }
  throw new Error(`no ${stepName} step in ${topic}`);
}

/** The open attempt's answer key at a position (test-only read of the local database). */
async function answerKey(
  phone: string,
  position: number,
): Promise<{ key: Record<string, unknown>; order: string[] }> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const r = await client.query(
      `SELECT ai.answer_key, ai.presented FROM attempt_items ai
       JOIN attempts a ON a.id = ai.attempt_id JOIN users u ON u.id = a.user_id
       WHERE u.phone_e164 = $1 AND a.status = 'in_progress' AND ai.position = $2
       ORDER BY a.started_at DESC LIMIT 1`,
      [`+998${phone}`, position],
    );
    const presented = r.rows[0].presented as { choices?: { id: string }[] };
    return {
      key: r.rows[0].answer_key as Record<string, unknown>,
      order: (presented.choices ?? []).map((c) => c.id),
    };
  } finally {
    await client.end();
  }
}

/** The learner's open attempt and the tries per position (test-only read). */
async function openAttempt(
  phone: string,
): Promise<{ id: string; tries: Record<number, number> } | null> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const r = await client.query(
      `SELECT a.id, ai.position, ai.tries FROM attempts a
       JOIN users u ON u.id = a.user_id JOIN attempt_items ai ON ai.attempt_id = a.id
       WHERE u.phone_e164 = $1 AND a.status = 'in_progress'`,
      [`+998${phone}`],
    );
    if (r.rows.length === 0) return null;
    const tries: Record<number, number> = {};
    for (const row of r.rows) tries[Number(row.position)] = Number(row.tries);
    return { id: String(r.rows[0].id), tries };
  } finally {
    await client.end();
  }
}

/**
 * What a sighted learner reads: the text without KaTeX's hidden MathML copy
 * (it carries the number again for screen readers, split into <mn> parts),
 * with KaTeX's thin spaces as spaces.
 */
async function visibleText(locator: Locator): Promise<string> {
  return locator.evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.katex-mathml, .visually-hidden').forEach((n) => n.remove());
    // KaTeX draws \, as an empty span with a margin: count it as the space it shows
    copy.querySelectorAll('.katex .mspace').forEach((n) => n.replaceWith(' '));
    document.body.appendChild(copy);
    const text = copy.innerText;
    copy.remove();
    return text;
  });
}

/** A run of five or more digits not grouped (F-04); null when there is none. */
const longDigitRun = (text: string): string | null => /\d{5,}/.exec(text)?.[0] ?? null;
const noLongDigitRuns = (text: string) => longDigitRun(text) === null;

for (const locale of ['uz-Latn', 'ru'] as const) {
  test.describe(locale, () => {
    const t = T[locale];

    test('feature off: real chapters show no exercises and send none', async ({
      browser,
    }, info) => {
      test.skip(ON, 'the API runs with interactive exercises on');
      const { page, payloads } = await learner(browser, info, locale);
      await page.goto(`${WEB_URL}/learn/${state.topics['numbers-to-ten-million']}`);
      await expect(page.locator('p.hint').filter({ hasText: '·' }).first()).toBeVisible();
      await expect(page.locator('section.exercise')).toHaveCount(0);
      const list = payloads.find((p) => /\/activities\?/.test(p.url));
      expect(list?.body ?? '{"items":[]}').toContain('"items":[]');
      await page.context().close();
    });

    test('learner flow: theory, practice right and wrong, solution, reload, final test, progress', async ({
      browser,
    }, info) => {
      test.skip(!ON, 'needs interactive exercises on');
      test.setTimeout(180_000);
      const { page, phone, payloads } = await learner(browser, info, locale);
      const topic = 'numbers-to-ten-million';

      // theory (the explanation becomes a text step)
      await openStep(page, topic, locale === 'ru' ? 'Текст' : 'Matn');
      const theory = page.locator('section.lesson-text');
      await expect(theory).toBeVisible();
      expect(noLongDigitRuns(await visibleText(theory)), 'F-04 in theory').toBe(true);

      // practice: wrong answers until the solution shows, a reload in between,
      // then every remaining question answered right; F-04 on every stem
      await openStep(page, topic, t.practiceStep);
      await page.getByRole('button', { name: t.start }).click();
      const question = page.locator('section.question');
      const counter = question.locator('.question-head span');
      await expect(counter).toBeVisible();
      const opened = await openAttempt(phone);
      expect(opened, 'practice attempt opened').not.toBeNull();
      const longRuns: string[] = [];
      const readStem = async () => {
        const text = await visibleText(question);
        const run = longDigitRun(text);
        if (run) longRuns.push(`${run} in: ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
      };
      const positionNow = async () =>
        Number(/(\d+)/.exec((await counter.textContent()) ?? '1')![1]);
      /** Clicks a button that moves on and waits for the next question or the summary. */
      const moveOn = async (name: string | RegExp) => {
        const before = await counter.textContent();
        await question.getByRole('button', { name, exact: typeof name === 'string' }).click();
        await expect
          .poll(async () =>
            (await question.isVisible()) ? await counter.textContent() : 'summary',
          )
          .not.toBe(before);
      };
      const answer = async (right: boolean) => {
        const at = await positionNow();
        const { key, order } = await answerKey(phone, at);
        if (order.length > 0) {
          const good = (key.correct as string[]) ?? [];
          const ids = right ? good : [order.find((id) => !good.includes(id))!];
          for (const id of ids) {
            await question.locator('fieldset.choices label').nth(order.indexOf(id)).click();
          }
        } else {
          const value = String(key.value).replace('.', ',');
          await question.locator('input.answer-input').fill(right ? value : `${value}1`);
        }
        await question.getByRole('button', { name: t.check, exact: true }).click();
      };

      const position = await positionNow();
      await readStem();
      await question.screenshot({ path: info.outputPath(`practice-question-${locale}.png`) });
      await answer(false);
      await expect(question.locator('.feedback')).toBeVisible();
      await expect(question.locator('.feedback')).not.toHaveClass(/success/);

      // reload: the same attempt, the answer already counted, same question open
      await page.reload();
      await openStep(page, topic, t.practiceStep);
      await page.getByRole('button', { name: t.start }).click();
      await expect(counter).toBeVisible();
      const kept = await openAttempt(phone);
      expect(kept?.id, 'practice attempt kept over a reload').toBe(opened!.id);
      expect(kept!.tries[position] ?? 0, 'wrong answer stored').toBeGreaterThanOrEqual(1);
      expect(await positionNow(), 'resumes at the open question').toBe(position);

      // wrong again until the question closes: the solution or right answer shows
      for (let i = 0; i < 5; i += 1) {
        if (await question.getByRole('button', { name: t.gotIt }).isVisible()) break;
        await answer(false);
        await expect(question.locator('.feedback')).toBeVisible();
      }
      const solution = question.locator('.feedback');
      await expect(solution).toContainText(t.notQuite);
      await solution.screenshot({ path: info.outputPath(`practice-solution-${locale}.png`) });
      await moveOn(t.gotIt);

      // the rest right, one by one, until the summary
      for (let i = 0; i < 40 && (await question.isVisible()); i += 1) {
        await readStem();
        await answer(true);
        await expect(question.locator('.feedback.success')).toContainText(t.correct);
        await moveOn(t.next);
      }
      await expect(page.locator('.practice-intro p.lead[role="status"]')).toBeVisible();
      await page.screenshot({ path: info.outputPath(`practice-summary-${locale}.png`) });
      expect(longRuns, 'F-04 in practice questions').toEqual([]);
      expect((await openAttempt(phone))?.id ?? null, 'practice attempt submitted').toBeNull();

      // final test: open or locked with its count, never an error
      await openStep(page, topic, t.masteryStep);
      await expect(page.getByText(t.mastery).first()).toBeVisible();

      // nothing received holds a key
      const all = payloads.map((p) => p.body).join('\n');
      for (const s of SECRETS) expect(all, s).not.toContain(s);
      expect(await progressState(phone, state.topics[topic]!)).not.toBeNull();
      await page.context().close();
    });

    test('F-18 and F-04: place value answer is neither sent nor shown; digits grouped', async ({
      browser,
    }, info) => {
      test.skip(!ON, 'needs interactive exercises on');
      const { page, payloads } = await learner(browser, info, locale);
      await openStep(page, 'numbers-to-ten-million', t.activityStep);
      const rev = state.revisions['g5-numbers-to-ten-million-visual-full-002']!;
      const list = payloads.find((p) => /\/activities\?/.test(p.url))!;
      const item = (
        JSON.parse(list.body).items as {
          revisionId: string;
          config: Record<string, unknown>;
          instanceId: string;
        }[]
      ).find((i) => i.revisionId === rev)!;
      expect(item.config).not.toHaveProperty('number');
      const places = item.config.places as { place: number; digit: number }[];
      const number = places.map((p) => p.digit).join('');
      expect(list.body).not.toContain(number);
      const exercise = page
        .locator('section.exercise')
        .nth(
          (JSON.parse(list.body).items as { revisionId: string }[]).findIndex(
            (i) => i.revisionId === rev,
          ),
        );
      await expect(exercise).toBeVisible();
      const shown = await exercise.innerText();
      expect(shown.replace(/\s/g, '')).not.toContain(number);
      expect(noLongDigitRuns(await visibleText(exercise)), 'F-04 grouped in the drawing').toBe(
        true,
      );
      await exercise.screenshot({ path: info.outputPath(`f18-place-value-${locale}.png`) });
      // still graded on the server: wrong then right
      const input = exercise.locator('input').first();
      await input.fill('1');
      await exercise.getByRole('button', { name: t.check }).click();
      await expect(exercise.getByText(t.wrong)).toBeVisible();
      await input.fill(number.replace(/\B(?=(\d{3})+(?!\d))/g, ' '));
      await exercise.getByRole('button', { name: t.check }).click();
      await expect(exercise.getByText(t.done)).toBeVisible();
      await page.context().close();
    });

    test('F-16/F-17: chart values; labels are drawn only when the content asks', async ({
      browser,
    }, info) => {
      test.skip(!ON, 'needs interactive exercises on');
      const { page, payloads } = await learner(browser, info, locale);
      for (const [topic, ref] of [
        ['numbers-to-one-million', 'g5-numbers-to-one-million-visual-full-003'],
        ['numbers-to-ten-million', 'g5-numbers-to-ten-million-visual-full-003'],
      ] as const) {
        payloads.length = 0;
        await openStep(page, topic, t.activityStep);
        const list = payloads.find((p) => /\/activities\?/.test(p.url))!;
        const items = JSON.parse(list.body).items as {
          revisionId: string;
          config: Record<string, unknown>;
        }[];
        const index = items.findIndex((i) => i.revisionId === state.revisions[ref]);
        const config = items[index]!.config;
        const chart = page.locator('section.exercise').nth(index).locator('svg.drawing');
        await expect(chart).toBeVisible();
        const labels = chart.locator('text.value-label');
        // content-dependent: the reviewed files do not set showValueLabels yet
        expect(config.showValueLabels ?? false).toBe(false);
        await expect(labels).toHaveCount(0);
        // every value is still in the text alternative
        const values = (config.categories as { value: number }[]).map((c) => c.value);
        const alt = (await chart.getAttribute('aria-label')) ?? '';
        for (const v of values) expect(alt.replace(/\s/g, '')).toContain(String(v));
        await chart.screenshot({ path: info.outputPath(`f16-f17-${ref}-${locale}.png`) });
      }
      await page.context().close();
    });

    test('F-44: the stated triangle is accepted, the same-area one refused', async ({
      browser,
    }, info) => {
      test.skip(!ON, 'needs interactive exercises on');
      const { page, payloads } = await learner(browser, info, locale);
      await openStep(page, 'triangle-base-height', t.activityStep);
      const list = payloads.find((p) => /\/activities\?/.test(p.url))!;
      const items = JSON.parse(list.body).items as {
        revisionId: string;
        config: Record<string, unknown>;
      }[];
      const index = items.findIndex(
        (i) => i.revisionId === state.revisions['g5-triangle-base-height-visual-full-003'],
      );
      expect(JSON.stringify(items[index]!.config)).not.toContain('points');
      const exercise = page.locator('section.exercise').nth(index);
      const build = async (points: [number, number][]) => {
        for (const [i, [x, y]] of points.entries()) {
          await exercise.getByLabel(`${t.point(i + 1)} x`).fill(String(x));
          await exercise.getByLabel(`${t.point(i + 1)} y`).fill(String(y));
        }
        await exercise.getByRole('button', { name: t.check }).click();
      };
      await build([
        [0, 0],
        [4, 0],
        [2, 3],
      ]);
      await expect(exercise.getByText(t.wrong)).toBeVisible();
      // the mirror image (foot 2 cells beyond the other end) is the same triangle
      await build([
        [2, 1],
        [6, 1],
        [0, 4],
      ]);
      await expect(exercise.getByText(t.done)).toBeVisible();
      await page.context().close();
    });

    test('F-45: triangle and labels stay inside the drawing at the slider extremes', async ({
      browser,
    }, info) => {
      test.skip(!ON, 'needs interactive exercises on');
      const { page, payloads } = await learner(browser, info, locale);
      await openStep(page, 'find-triangle-area', t.activityStep);
      const list = payloads.find((p) => /\/activities\?/.test(p.url))!;
      const items = JSON.parse(list.body).items as { revisionId: string }[];
      const index = items.findIndex(
        (i) => i.revisionId === state.revisions['g5-find-triangle-area-visual-full-001'],
      );
      const exercise = page.locator('section.exercise').nth(index);
      const sliders = exercise.locator('input[type="range"]');
      await expect(sliders).toHaveCount(3);
      for (const [b, h, d] of [
        [2, 2, -3],
        [2, 10, 15],
      ]) {
        const moved = page.waitForResponse((r) => /\/explore/.test(r.url()));
        await sliders.nth(0).fill(String(b));
        await sliders.nth(1).fill(String(h));
        await sliders.nth(2).fill(String(d));
        await moved;
        await page.waitForTimeout(400);
        const svg = exercise.locator('svg.drawing');
        const fits = await svg.evaluate((el) => {
          const s = el as SVGSVGElement;
          const vb = s.viewBox.baseVal;
          return Array.from(s.querySelectorAll('text, polygon, line')).every((n) => {
            const b = (n as SVGGraphicsElement).getBBox();
            return (
              b.x >= vb.x - 0.01 &&
              b.y >= vb.y - 0.01 &&
              b.x + b.width <= vb.x + vb.width + 0.01 &&
              b.y + b.height <= vb.y + vb.height + 0.01
            );
          });
        });
        expect(fits, `b=${b}, h=${h}, d=${d}`).toBe(true);
        await svg.screenshot({ path: info.outputPath(`f45-b${b}-h${h}-d${d}-${locale}.png`) });
      }
      await page.context().close();
    });

    test('topic pictures: sanitised SVG with alt text in the reader’s language', async ({
      browser,
    }, info) => {
      test.skip(!ON, 'needs interactive exercises on');
      const { page } = await learner(browser, info, locale);
      await page.goto(`${WEB_URL}/learn/${state.topics['triangle-base-height']}`);
      const picture = page.locator('.lesson-pictures img').first();
      await expect(picture).toBeVisible();
      const alt = (await picture.getAttribute('alt')) ?? '';
      expect(alt).toMatch(locale === 'ru' ? /Остроугольный треугольник/ : /o'tkir burchakli/);
      expect(
        await picture.evaluate((img) => (img as HTMLImageElement).naturalWidth),
      ).toBeGreaterThan(0);
      await page
        .locator('.lesson-pictures')
        .screenshot({ path: info.outputPath(`pictures-${locale}.png`) });
      await page.context().close();
    });
  });
}
