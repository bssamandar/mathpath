/**
 * Interactive exercises on the learner's screen: every one of the 26
 * components, plus a generated task, a choice, an ordering and a slider
 * explorer, in Uzbek and Russian, on the screen size of the project that runs
 * this file (desktop, tablet, phone; see playwright.config.ts).
 *
 * For each exercise: the picture is drawn from its config and fits the screen,
 * a wrong answer is refused and the right one accepted by the server, nothing
 * the browser receives gives the answer away, and the topic becomes "learning".
 * Phones and tablets answer by touch; the desktop answers with the keyboard.
 *
 * Needs the API with interactive exercises on (E2E_INTERACTIVE=on, see
 * start-stack.sh); with the feature off, web.activities-off.spec.ts runs instead.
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
import {
  ACTIVITIES_STATE,
  type Asset,
  componentAssets,
  extraAssets,
  newLearner,
  progressState,
} from '../activities-fixture';
import { expectAccessible, WEB_URL } from '../helpers';

test.skip(process.env.E2E_INTERACTIVE !== 'on', 'interactive exercises are off in this run');

type Locale = 'uz-Latn' | 'ru';
const TEXT = {
  'uz-Latn': {
    next: 'Keyingisi',
    check: 'Tekshirish',
    done: 'Tayyor. Barakalla!',
    wrong: 'Unchalik emas',
    another: 'Boshqa masala',
    understood: 'Tushundim',
    point: (n: number) => `${n}-nuqta`,
    moveUp: (item: string) => `«${item}» ni yuqoriga`,
  },
  ru: {
    next: 'Дальше',
    check: 'Проверить',
    done: 'Готово. Молодец!',
    wrong: 'Не совсем',
    another: 'Другая задача',
    understood: 'Понятно',
    point: (n: number) => `Точка ${n}`,
    moveUp: (item: string) => `Поднять «${item}» выше`,
  },
} as const;

/**
 * What the drawing's text alternative must say, from the sample config: the
 * numbers a learner needs, in the reader's language. Checked against the
 * config by hand when this list was written.
 */
const LABELS: Record<string, [uz: RegExp, ru: RegExp]> = {
  angle_explorer: [/^Ikki nur orasidagi burchak\. Uni o‘lcha\.$/, /^Угол между двумя лучами\./],
  angle_relationships: [/yoyiq burchak\); biri 65°/, /развёрнутый угол\); один равен 65°/],
  // values separated by a semicolon, as a decimal comma could be misread
  average_balance: [/Qiymatlari 4; 8; 6 /, /значениями 4; 8; 6/],
  composite_area: [
    /Eni 6 sm, bo‘yi 4 sm .* balandligi 3 sm/,
    /шириной 6 см и высотой 4 см .* высотой 3 см/,
  ],
  coordinate_plot: [/^A, B nuqtalari/, /с точками A, B/],
  cube_volume: [/4 × 3 × 2 sm\.$/, /4 на 3 на 2 см\.$/],
  data_chart: [/Dushanba 12, Seshanba 18, Chorshanba 9, Payshanba 21/, /Пн 12, Вт 18, Ср 9, Чт 21/],
  decimal_grid: [/100 bo‘lakdan 35 tasi/, /закрашено 35 из 100/],
  drag_drop: [/3.*Toq.*Juft.*4/s, /3.*Нечётные.*Чётные.*4/s],
  fraction_model: [/^8 ta teng bo‘lakka/, /на 8 равных частей/],
  fraction_operation: [/1 4 \+ 1 2 = \?/, /1 4 \+ 1 2 = \?/],
  geometry_3d: [/^4 ta kubchadan/, /из 4 кубиков/],
  geometry_constructor: [/0 dan 12 gacha kvadrat to‘r/, /от 0 до 12 по обеим осям/],
  liquid_volume: [/^500 ml li o‘lchov idishi, 10 bo‘lim/, /на 500 мл, 10 делений/],
  matching_pairs: [/1\/2.*1\/4/s, /1\/2.*1\/4/s],
  number_line: [/^0 dan 10 gacha sonlar o‘qi/, /от 0 до 10/],
  percentage_grid: [/100 bo‘lakdan 35 tasi/, /закрашено 35 из 100/],
  // grouped with a no-break space (F-04)
  place_value: [/^7\s000\s000 \+ 4000 \+ 30 \+ 5 = \?$/, /^7\s000\s000 \+ 4000 \+ 30 \+ 5 = \?$/],
  polygon_angles: [
    /^4 tomonli ko‘pburchak, burchaklari 90, 80, 100/,
    /4 сторонами и углами 90, 80, 100/,
  ],
  protractor: [/^Ikki nur orasidagi burchak\./, /^Угол между двумя лучами\./],
  quadrilateral_explorer: [
    /^Asosi 5, balandligi 4 bo‘lgan romb/,
    /^Ромб с основанием 5 и высотой 4/,
  ],
  rate_table: [/^kg va so‘m jadvali/, /кг и сум/],
  ratio_bar: [/^2 : 3 nisbatdagi/, /отношении 2 : 3, одна часть равна 4/],
  step_solver: [/^2 \+ 3 × \(4 − 1\) = \?$/, /^2 \+ 3 × \(4 − 1\) = \?$/],
  triangle_area: [
    /^Asosi 8 sm, balandligi 6 sm bo‘lgan uchburchak/,
    /основанием 8 см и высотой 6 см/,
  ],
  unit_conversion: [/^2,5 km ni m ga aylantiring/, /^Переведите 2,5 км в м/],
};

/**
 * Pictures where the answer is not something to read off: neither the
 * drawing nor its text alternative may show it.
 */
const ANSWER_HIDDEN = [
  'angle_explorer',
  'protractor',
  'triangle_area',
  'composite_area',
  'cube_volume',
  'place_value',
  'unit_conversion',
  'step_solver',
  'fraction_operation',
  'rate_table',
  'angle_relationships',
];

/** Things that would give an answer away if they reached the browser. */
const SECRETS = [
  'expectedAnswer',
  'responseSpec',
  'itemIds',
  'correctWhen',
  '"correct"',
  'tolerance',
  '"variables"',
  '"constraints"',
  '"bindings"',
];

let topics: Record<string, string> = {};
test.beforeAll(() => {
  topics = (JSON.parse(readFileSync(ACTIVITIES_STATE, 'utf8')) as { topics: typeof topics }).topics;
});

/** A new learner signed in on this project's device, reading in `locale`. */
async function learnerPage(
  browser: Browser,
  info: TestInfo,
  locale: Locale,
): Promise<{ page: Page; phone: string; payloads: string[] }> {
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
  const payloads: string[] = [];
  page.on('response', (r) => {
    // What the learner is shown (exercise lists, new tasks, explorer moves);
    // grade replies are left out, as they say "correct" by design.
    if (
      /\/api\/v1\/(topics\/[^/]+\/activities|activities\/[^/]+\/(instances|explore))/.test(r.url())
    ) {
      r.text().then(
        (body) => payloads.push(body),
        () => {},
      );
    }
  });
  return { page, phone, payloads };
}

const touch = (info: TestInfo) => Boolean(info.project.use.hasTouch);

/** Presses a button: a tap on touch screens, Enter from the keyboard on the desktop. */
async function press(button: Locator, info: TestInfo): Promise<void> {
  await expect(button).toBeEnabled();
  if (touch(info)) await button.tap();
  else {
    await button.focus();
    await button.press('Enter');
  }
}

/** Opens the topic and moves to its exercise step. */
async function openExercise(page: Page, slug: string, locale: Locale): Promise<Locator> {
  const loaded = page.waitForResponse((r) => /\/activities\?/.test(r.url()));
  await page.goto(`${WEB_URL}/learn/${topics[slug]}`);
  await loaded;
  const exercise = page.locator('section.exercise');
  // The lesson's own step (the final test) comes first, then the exercise.
  await expect(page.locator('ol.stepper li')).toHaveCount(2);
  await page.getByRole('button', { name: TEXT[locale].next }).click();
  await expect(exercise).toBeVisible();
  return exercise;
}

/** The page has no sideways scrolling and the picture is inside the screen. */
async function expectFits(page: Page, picture: Locator): Promise<void> {
  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(1);
  const box = await picture.boundingBox();
  const width = page.viewportSize()!.width;
  expect(box, 'picture is drawn').not.toBeNull();
  expect(box!.width).toBeGreaterThan(40);
  expect(box!.height).toBeGreaterThan(16);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
}

const decimal = (v: number | string) => String(v).replace('.', ',');

async function answerNumber(
  exercise: Locator,
  info: TestInfo,
  locale: Locale,
  value: string,
): Promise<void> {
  const input = exercise.locator('input.input');
  if (touch(info)) await input.tap();
  await input.fill(value);
  if (touch(info)) await exercise.getByRole('button', { name: TEXT[locale].check }).tap();
  else await input.press('Enter');
}

// The exercise's own message line (explorer read-outs are status regions too).
const message = (exercise: Locator) => exercise.locator(':scope > p[role="status"]');
async function expectWrong(exercise: Locator, locale: Locale): Promise<void> {
  await expect(message(exercise)).toContainText(TEXT[locale].wrong);
}
async function expectDone(exercise: Locator, locale: Locale): Promise<void> {
  await expect(message(exercise)).toHaveText(TEXT[locale].done);
}

/** Answers one exercise of the fixture: once wrong where it can be, then right. */
async function solve(
  page: Page,
  exercise: Locator,
  a: Asset,
  info: TestInfo,
  locale: Locale,
): Promise<void> {
  const t = TEXT[locale];
  const text = (x: Record<string, string>) => x[locale]!;
  if (a.component === 'drag_drop') {
    const c = a.config as {
      items: { id: string; text: Record<string, string> }[];
      targets: { id: string; text: Record<string, string>; itemIds: string[] }[];
    };
    const row = (item: (typeof c.items)[number]) =>
      exercise.locator('label.row', { hasText: text(item.text) }).locator('select');
    for (const item of c.items) await row(item).selectOption({ label: text(c.targets[0]!.text) });
    await press(exercise.getByRole('button', { name: t.check }), info);
    await expectWrong(exercise, locale);
    for (const item of c.items) {
      const target = c.targets.find((x) => x.itemIds.includes(item.id))!;
      await row(item).selectOption({ label: text(target.text) });
    }
    await press(exercise.getByRole('button', { name: t.check }), info);
    return;
  }
  if (a.component === 'matching_pairs') {
    const c = a.config as {
      pairs: { left: Record<string, string>; right: Record<string, string> }[];
    };
    for (const p of c.pairs) {
      await exercise
        .locator('label.row', { hasText: text(p.left) })
        .locator('select')
        .selectOption({ label: text(p.right) });
    }
    await press(exercise.getByRole('button', { name: t.check }), info);
    return;
  }
  if (a.component === 'geometry_constructor') {
    const points = (a.config as { points: [number, number][] }).points;
    if (touch(info)) {
      // Tap the grid where each corner is; the grid size is in its text alternative.
      const grid = exercise.locator('svg.drawing');
      const size = Number(/(\d+)\D*$/.exec((await grid.getAttribute('aria-label')) ?? '')![1]);
      const box = (await grid.boundingBox())!;
      for (const [x, y] of points) {
        await grid.tap({
          position: {
            x: ((1 + x) / (size + 2)) * box.width,
            y: ((1 + size - y) / (size + 2)) * box.height,
          },
        });
      }
      for (const [i, [x, y]] of points.entries()) {
        await expect(exercise.getByLabel(`${t.point(i + 1)} x`)).toHaveValue(String(x));
        await expect(exercise.getByLabel(`${t.point(i + 1)} y`)).toHaveValue(String(y));
      }
    } else {
      for (const [i, [x, y]] of points.entries()) {
        await exercise.getByLabel(`${t.point(i + 1)} x`).fill(String(x));
        await exercise.getByLabel(`${t.point(i + 1)} y`).fill(String(y));
      }
    }
    // A figure in the plane drawn in the wrong place is still accepted; a
    // different shape is not. Here the reference itself is sent.
    await press(exercise.getByRole('button', { name: t.check }), info);
    return;
  }
  const spec = a.responseSpec as
    | {
        type: string;
        options?: { id: string; text: Record<string, string>; correct?: boolean }[];
        items?: { id: string; text: Record<string, string> }[];
      }
    | undefined;
  if (spec?.type === 'single_choice') {
    const wrong = spec.options!.find((o) => !o.correct)!;
    const right = spec.options!.find((o) => o.correct)!;
    const pick = async (o: typeof right) => {
      const radio = exercise.getByRole('radio', { name: text(o.text), exact: true });
      if (touch(info)) await radio.tap();
      else {
        await radio.focus();
        await radio.press('Space');
      }
      await expect(radio).toBeChecked();
    };
    await pick(wrong);
    await press(exercise.getByRole('button', { name: t.check }), info);
    await expectWrong(exercise, locale);
    await pick(right);
    await press(exercise.getByRole('button', { name: t.check }), info);
    return;
  }
  if (spec?.type === 'ordering') {
    const want = spec.items!.map((i) => text(i.text));
    // The list never starts in the right order, so sending it as it is fails.
    await press(exercise.getByRole('button', { name: t.check }), info);
    await expectWrong(exercise, locale);
    // Move each item up until it is in its place (the list starts shuffled).
    for (const [place, item] of want.entries()) {
      for (let guard = 0; guard < want.length; guard++) {
        const now = await exercise.locator('ol.order li .chip').allTextContents();
        const at = now.findIndex((s) => s.trim() === item);
        if (at <= place) break;
        await press(exercise.getByRole('button', { name: t.moveUp(item) }), info);
      }
    }
    await press(exercise.getByRole('button', { name: t.check }), info);
    return;
  }
  if (spec?.type === 'numeric') {
    // A generated task: the numbers are in the prompt; another task has others.
    const lead = exercise.locator('p.lead');
    const numbers = async () => ((await lead.textContent()) ?? '').match(/\d+/g)!.map(Number);
    const first = await numbers();
    let next = first;
    for (let i = 0; i < 6 && next.join() === first.join(); i++) {
      await press(exercise.getByRole('button', { name: t.another }), info);
      await expect(lead).not.toHaveText('');
      await page.waitForTimeout(200);
      next = await numbers();
    }
    expect(next, 'another task has other numbers').not.toEqual(first);
    const [b, h] = next as [number, number];
    expect(await exercise.locator('svg.drawing').getAttribute('aria-label')).toContain(String(b));
    await answerNumber(exercise, info, locale, String((b * h) / 2 + 1));
    await expectWrong(exercise, locale);
    await answerNumber(exercise, info, locale, decimal((b * h) / 2));
    return;
  }
  if (a.explore) {
    const slider = exercise.getByRole('slider').first();
    const readouts = exercise.locator('dl.readouts');
    const before = await readouts.textContent();
    await slider.focus();
    await slider.press('ArrowRight');
    await expect(readouts).not.toHaveText(before ?? '');
    await expect(readouts).toContainText('14');
    await press(exercise.getByRole('button', { name: t.understood }), info);
    return;
  }
  if (a.mode === 'answer' && a.expectedAnswer) {
    const value = Number(a.expectedAnswer.value);
    await answerNumber(exercise, info, locale, decimal(value + 1));
    await expectWrong(exercise, locale);
    await answerNumber(exercise, info, locale, decimal(value));
    return;
  }
  // Something to look at and play with: the learner says they understood.
  if (a.component === 'fraction_model') {
    const part = exercise.locator('[aria-checked]').first();
    await expect(part).toHaveAttribute('aria-checked', 'false');
    if (touch(info)) await part.tap();
    else await part.click();
    await expect(part).toHaveAttribute('aria-checked', 'true');
  }
  await press(exercise.getByRole('button', { name: t.understood }), info);
}

const ALL = [...componentAssets(), ...extraAssets()];

for (const locale of ['uz-Latn', 'ru'] as const) {
  test.describe(`${locale}`, () => {
    test.describe.configure({ mode: 'serial' });
    let page: Page;
    let phone: string;
    let payloads: string[];
    test.beforeAll(async ({ browser }, info) => {
      ({ page, phone, payloads } = await learnerPage(browser, info, locale));
    });
    test.afterAll(async () => {
      await page.context().close();
    });

    for (const a of ALL) {
      // eslint-disable-next-line no-empty-pattern -- the page is shared by the describe block
      test(`${a.topicSlug}: drawn, graded on the server, no key in the browser`, async ({}, info) => {
        payloads.length = 0;
        const exercise = await openExercise(page, a.topicSlug, locale);
        await expect(exercise.locator('p.lead')).not.toHaveText('');
        // The picture follows the prompt: a drawing, an expression or a table;
        // sorting and matching show their list there instead.
        const picture = exercise.locator(':scope > p.lead + *');
        await expect(picture).toBeVisible();
        const label = (
          await picture.evaluate(
            (el: {
              getAttribute(name: string): string | null;
              querySelector(s: string): { getAttribute(name: string): string | null } | null;
              innerText?: string;
            }) =>
              el.getAttribute('aria-label') ??
              el.querySelector('[aria-label]')?.getAttribute('aria-label') ??
              el.innerText ??
              '',
          )
        ).replace(/\s+/g, ' ');
        expect(label.trim().length, 'picture has a text alternative').toBeGreaterThan(2);
        if (a.topicSlug.startsWith('c-')) {
          // Drawn from the sample's config, with units and decimals as the reader writes them.
          expect(label).toMatch(LABELS[a.component]![locale === 'ru' ? 1 : 0]);
          if (ANSWER_HIDDEN.includes(a.component) && a.expectedAnswer) {
            const shown = `${label}\n${await picture.innerText()}`;
            const answer = decimal(a.expectedAnswer.value);
            expect(shown, 'the picture gives the answer away').not.toMatch(
              new RegExp(`(^|[^\\d,])${answer.replace(/[.,]/g, '[.,]')}($|[^\\d,])`),
            );
          }
        }
        await expectFits(page, picture);
        info.annotations.push({ type: 'label', description: label });
        await page.screenshot({
          path: info.outputPath(`${a.topicSlug}.png`),
          fullPage: false,
        });

        await solve(page, exercise, a, info, locale);
        await expectDone(exercise, locale);

        const seen = payloads.join('\n');
        expect(seen.length).toBeGreaterThan(0);
        for (const secret of SECRETS)
          expect(seen, `browser received ${secret}`).not.toContain(secret);
        expect(await progressState(phone, topics[a.topicSlug]!)).toBe('learning');
      });
    }

    test('the exercise screens pass the accessibility check', async () => {
      for (const slug of ['c-drag-drop', 'c-geometry-constructor', 'x-explore']) {
        await openExercise(page, slug, locale);
        await expectAccessible(page);
      }
    });
  });
}
