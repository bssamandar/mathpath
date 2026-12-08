/**
 * Every example in docs/guides/examples/all-components.visual.json that has a
 * learner screen is drawn in Uzbek and Russian. The same file passes the
 * importer's checks (apps/api visual tests), so a sample is proven end to end
 * from import format to drawing.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Activity } from '../lib/activities';
// The server's own reduction (pure, no dependencies), so these drawings get exactly what is sent.
import { studentConfig } from '../../api/src/activities/student-config';
import { PROBES } from '../../api/test/fixtures/compat-assets';
import { ActivityStep } from './activity-step';
import { I18nProvider } from './i18n-provider';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));

interface Sample {
  externalRef: string;
  component: string;
  mode: 'explore' | 'answer' | 'display';
  prompt: Record<string, string>;
  config: Record<string, unknown>;
  expectedAnswer?: { value: number; unit?: string };
}
const load = (name: string) =>
  (
    JSON.parse(readFileSync(resolve(__dirname, '../../../docs/guides/examples', name), 'utf8')) as {
      assets: Sample[];
    }
  ).assets;
const samples = [...load('all-components.visual.json'), ...load('extra-components.visual.json')];

const SUPPORTED = [
  'triangle_area',
  'number_line',
  'fraction_model',
  'place_value',
  'fraction_operation',
  'decimal_grid',
  'percentage_grid',
  'step_solver',
  'average_balance',
  'composite_area',
  'quadrilateral_explorer',
  'ratio_bar',
  'angle_explorer',
  'protractor',
  'cube_volume',
  'geometry_3d',
  'drag_drop',
  'matching_pairs',
  'geometry_constructor',
  'data_chart',
  'coordinate_plot',
  'angle_relationships',
  'polygon_angles',
  'unit_conversion',
  'rate_table',
  'liquid_volume',
];

type Text = Record<string, string>;
/** What the server sends: the config of a sorting, matching or construction exercise has its key removed. */
function learnerConfig(s: Sample): Record<string, unknown> {
  const c = s.config as never as Record<string, never>;
  if (s.component === 'drag_drop') {
    const d = c as unknown as {
      items: { id: string; text: Text }[];
      targets: { id: string; text: Text }[];
    };
    return {
      items: d.items.map((i) => ({ id: i.id, text: i.text['uz-Latn'] })),
      targets: d.targets.map((t) => ({ id: t.id, text: t.text['uz-Latn'] })),
    };
  }
  if (s.component === 'matching_pairs') {
    const m = c as unknown as { pairs: { left: Text; right: Text }[] };
    return {
      lefts: m.pairs.map((p) => p.left['uz-Latn']),
      rights: m.pairs.map((p) => p.right['uz-Latn']).reverse(),
    };
  }
  if (s.component === 'geometry_constructor') {
    const g = c as unknown as { shape: string; points: unknown[] };
    return { shape: g.shape, pointCount: g.points.length, grid: 12 };
  }
  return studentConfig(s.component, s.mode, s.config);
}
const kindOf = (s: Sample): Activity['kind'] =>
  s.component === 'drag_drop'
    ? 'drag_drop'
    : s.component === 'matching_pairs'
      ? 'matching'
      : s.component === 'geometry_constructor'
        ? 'construct'
        : s.mode === 'answer'
          ? 'number'
          : 'explore';

const asActivity = (s: Sample): Activity => ({
  revisionId: s.externalRef,
  ref: s.externalRef,
  component: s.component,
  mode: s.mode === 'answer' ? 'answer' : 'explore',
  kind: kindOf(s),
  supported: true,
  prompt: s.prompt['uz-Latn']!,
  config: learnerConfig(s),
  unit: s.expectedAnswer?.unit ?? null,
  done: false,
});

const render = (a: Activity, locale: 'uz-Latn' | 'ru') =>
  renderToStaticMarkup(
    <I18nProvider locale={locale}>
      <ActivityStep activities={[a]} onChange={() => {}} />
    </I18nProvider>,
  );

describe('learner drawings', () => {
  it('has a sample for every drawn component', () => {
    const have = new Set(samples.map((s) => s.component));
    for (const c of SUPPORTED) expect(have.has(c), c).toBe(true);
  });

  for (const component of SUPPORTED) {
    it(`draws ${component} in both languages with a text alternative`, () => {
      const sample = samples.find((s) => s.component === component)!;
      for (const locale of ['uz-Latn', 'ru'] as const) {
        const html = render(asActivity(sample), locale);
        expect(html, `${component} ${locale}`).toMatch(
          /<(svg|table|select|p class="math-text"|p class="expression")/,
        );
        // Every drawing names itself for screen readers and no text key is left unresolved.
        expect(html).toMatch(/aria-label="[^"]+"|<table|<select|math-text|expression/);
        expect(html).not.toMatch(/activity\.|place\.\d|undefined|NaN/);
      }
    });
  }

  it('lets the learner act on sorting, matching and construction exercises', () => {
    for (const [component, marker] of [
      ['drag_drop', '<select'],
      ['matching_pairs', '<select'],
      ['geometry_constructor', 'aria-label="Point 1'],
    ] as const) {
      const sample = samples.find((s) => s.component === component)!;
      expect(render(asActivity(sample), 'uz-Latn')).toContain(
        marker === '<select' ? marker : '-nuqta',
      );
    }
  });

  it('shows a place value number only in expanded form when it has to be written', () => {
    const base = samples.find((x) => x.component === 'place_value')!;
    const html = render(
      asActivity({ ...base, mode: 'answer', expectedAnswer: { value: 1 } }),
      'uz-Latn',
    );
    expect(html).not.toContain('<table');
    expect(html).toContain('= ?');
  });

  it('draws the digits of a place value answer in a table with classes, zeros kept, never the number', () => {
    const base = samples.find((x) => x.component === 'place_value')!;
    for (const locale of ['uz-Latn', 'ru'] as const) {
      const html = render(
        asActivity({
          ...base,
          mode: 'answer',
          config: { number: 9010060, showExpanded: true, view: 'table', showClasses: true },
          expectedAnswer: { value: 9010060 },
        }),
        locale,
      );
      expect(html).toContain('<table');
      expect(html).not.toMatch(/9\s?010\s?060|9 000 000/);
      expect(
        html
          .match(/<td>(\d)<\/td>/g)!
          .map((d) => d.replace(/\D/g, ''))
          .join(''),
      ).toBe('9010060');
      expect(html).toContain(locale === 'ru' ? 'Класс миллионов' : 'Millionlar sinfi');
      expect(html).toContain(locale === 'ru' ? 'Класс тысяч' : 'Minglar sinfi');
    }
  });

  it('writes chart values above the bars when asked, five digits and more grouped (F-16/F-17)', () => {
    const base = samples.find((x) => x.component === 'data_chart')!;
    const categories = [6100, 6500, 87000].map((value, i) => ({
      label: { 'uz-Latn': `K${i}`, ru: `К${i}` },
      value,
    }));
    for (const locale of ['uz-Latn', 'ru'] as const) {
      const html = render(
        asActivity({
          ...base,
          mode: 'explore',
          config: { chart: 'bar', categories, showValueLabels: true },
        }),
        locale,
      );
      for (const v of ['6100', '6500', '87\u00a0000']) {
        expect(html).toContain(`aria-hidden="true">${v}</text>`);
      }
      // the screen reader label keeps every value
      expect(html).toMatch(/aria-label="[^"]*87\u00a0000/);
    }
    const plain = render(
      asActivity({ ...base, mode: 'explore', config: { chart: 'bar', categories } }),
      'uz-Latn',
    );
    expect(plain).not.toContain('class="value-label"');
  });

  it('controls the altitude, its number and the screen reader text separately (F-44/F-45)', () => {
    const base = samples.find((x) => x.component === 'triangle_area')!;
    const draw = (extra: Record<string, unknown>, locale: 'uz-Latn' | 'ru' = 'uz-Latn') =>
      render(
        asActivity({
          ...base,
          mode: 'explore',
          config: { base: 6, height: 7, apexOffset: 2, showGrid: false, unit: 'cm', ...extra },
        }),
        locale,
      );
    const hidden = draw({ showAltitude: false });
    expect(hidden).not.toContain('stroke-dasharray="4 3"');
    expect(hidden).not.toMatch(/>7 sm</);
    expect(hidden).toMatch(/aria-label="Asosi 6 sm bo‘lgan uchburchak\."/);
    const lineOnly = draw({ showAltitude: true, showHeightLabel: false });
    expect(lineOnly).toContain('stroke-dasharray="4 3"');
    expect(lineOnly).not.toMatch(/>7 sm</);
    const numberOnly = draw({ showAltitude: false, showHeightLabel: true }, 'ru');
    expect(numberOnly).not.toContain('stroke-dasharray="4 3"');
    expect(numberOnly).toMatch(/>7 см</);
    expect(numberOnly).toContain('высотой 7 см');
    const none = draw({ showAltitude: false, showBaseLabel: false });
    expect(none).toMatch(/aria-label="Uchburchak\."/);
    expect(none).not.toMatch(/>6 sm</);
    const obtuse = draw({ showAltitude: true, apexOffset: 9 });
    expect(obtuse).toContain('stroke-dasharray="2 3"');
  });

  it('chapter 11: an angle to estimate stays unwritten, in the drawing and its screen reader text', () => {
    const explorer = samples.find((s) => s.component === 'angle_explorer')!;
    for (const locale of ['uz-Latn', 'ru'] as const) {
      const html = render(
        asActivity({ ...explorer, mode: 'explore', config: { angle: 40, showMeasure: false } }),
        locale,
      );
      expect(html).not.toMatch(/40°|40 grad|40 градус/);
      const pair = render(
        asActivity({
          ...samples.find((s) => s.component === 'angle_relationships')!,
          mode: 'explore',
          config: { relation: 'supplementary', angle: 130, showMeasure: false },
        }),
        locale,
      );
      expect(pair).not.toContain('130');
    }
  });

  it('chapter 5: counting cubes does not say the count', () => {
    const solid = samples.find((s) => s.component === 'geometry_3d')!;
    const cubes = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    const html = render(
      asActivity({
        ...solid,
        mode: 'answer',
        config: { cubes, view: 'isometric' },
        expectedAnswer: { value: 4 },
      }),
      'uz-Latn',
    );
    expect(html).toContain('Kubchalardan yig‘ilgan jism.');
    expect(html).not.toMatch(/4 ta kubcha/);
  });

  it('never writes the measure of an angle that has to be read', () => {
    const angle = {
      ...samples.find((s) => s.component === 'angle_explorer')!,
      mode: 'answer' as const,
    };
    const shown = angle.config.angle as number;
    const html = render(
      asActivity({ ...angle, config: { ...angle.config, showMeasure: true } }),
      'uz-Latn',
    );
    expect(html).not.toContain(`${shown}°`);
    expect(html).not.toContain(`${shown} gradus`);
  });

  it('does not put the answer of an answer exercise into the markup', () => {
    for (const s of samples.filter((x) => x.mode === 'answer' && SUPPORTED.includes(x.component))) {
      if (
        ['number_line', 'percentage_grid', 'decimal_grid', 'average_balance'].includes(s.component)
      )
        continue; // the drawing itself is the question
      const html = render(asActivity(s), 'uz-Latn');
      expect(html, s.component).not.toContain(`value="${s.expectedAnswer!.value}"`);
    }
  });
});

describe('chapters 5, 11, 12, 13 test assets', () => {
  for (const [name, probe] of Object.entries(PROBES)) {
    it(`draws: ${name}`, () => {
      const sample = {
        externalRef: 'compat',
        prompt: { 'uz-Latn': 'Savol', ru: 'Задание' },
        ...probe,
      } as unknown as Sample;
      for (const locale of ['uz-Latn', 'ru'] as const) {
        const html = render(asActivity(sample), locale);
        expect(html).not.toMatch(/activity\.|place\.\d|undefined|NaN/);
        expect(html.length).toBeGreaterThan(100);
      }
    });
  }
});

describe('question pictures', () => {
  it('draws the picture bound to a question, without any input', async () => {
    const { QuestionPicture } = await import('./activity-step');
    const html = renderToStaticMarkup(
      <I18nProvider locale="uz-Latn">
        <QuestionPicture
          visual={{
            component: 'fraction_model',
            mode: 'display',
            caption: 'Rasm',
            config: { shape: 'circle', parts: 9, target: [5, 9] },
          }}
        />
      </I18nProvider>,
    );
    expect(html).toContain('aria-label="Rasm"');
    expect(html).toContain('<svg');
    expect(html).not.toContain('<input');
    expect(html).not.toContain('<form');
    // nine slices, five of them shaded, none of them clickable
    expect(html.match(/<path /g)).toHaveLength(9);
    expect(html.match(/fill="var\(--color-accent/g)).toHaveLength(5);
    expect(html).not.toContain('role="checkbox"');
  });
});

describe('choice, ordering and explore exercises', () => {
  const base: Activity = {
    revisionId: 'r1',
    ref: 'x-one',
    component: 'angle_explorer',
    mode: 'answer',
    kind: 'choice',
    supported: true,
    prompt: 'Savol',
    config: { angle: 40, showMeasure: true },
    unit: null,
    done: false,
  };
  const options = [
    { id: 'acute', text: 'o‘tkir' },
    { id: 'obtuse', text: 'o‘tmas' },
  ];
  it('draws radio buttons for one choice, check boxes for several, buttons for ordering', () => {
    for (const locale of ['uz-Latn', 'ru'] as const) {
      const one = render({ ...base, options }, locale);
      expect(one).toContain('type="radio"');
      expect(one).toContain('o‘tkir');
      const many = render({ ...base, kind: 'multi', options }, locale);
      expect(many).toContain('type="checkbox"');
      const order = render({ ...base, kind: 'order', options }, locale);
      expect(order).toContain('<ol');
      expect(order).toMatch(/aria-label="[^"]*o‘tkir/);
      for (const html of [one, many, order]) expect(html).not.toMatch(/activity\.|undefined|NaN/);
    }
  });
  it('draws sliders with read-outs for an explore exercise', () => {
    const html = render(
      {
        ...base,
        kind: 'explore',
        mode: 'explore',
        component: 'triangle_area',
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
            { name: 'b', label: 'Asos', min: 3, max: 12, step: 1, value: 6, unit: 'cm' },
          ],
          readouts: [{ label: 'Yuza', value: '12', unit: 'cm2' }],
        },
      },
      'uz-Latn',
    );
    expect(html).toContain('type="range"');
    expect(html).toContain('min="3"');
    expect(html).toContain('Yuza');
    expect(html).toContain('12 sm²');
  });
});
