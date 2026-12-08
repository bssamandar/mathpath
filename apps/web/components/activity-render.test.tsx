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
const samples = (
  JSON.parse(
    readFileSync(
      resolve(__dirname, '../../../docs/guides/examples/all-components.visual.json'),
      'utf8',
    ),
  ) as { assets: Sample[] }
).assets;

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
];

const asActivity = (s: Sample): Activity => ({
  revisionId: s.externalRef,
  ref: s.externalRef,
  component: s.component,
  mode: s.mode === 'answer' ? 'answer' : 'explore',
  supported: true,
  prompt: s.prompt['uz-Latn']!,
  config: s.config,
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
          /<(svg|table|p class="math-text"|p class="expression")/,
        );
        // Every drawing names itself for screen readers and no text key is left unresolved.
        expect(html).toMatch(/aria-label="[^"]+"|<table|math-text|expression/);
        expect(html).not.toMatch(/activity\.|place\.\d|undefined|NaN/);
      }
    });
  }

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
