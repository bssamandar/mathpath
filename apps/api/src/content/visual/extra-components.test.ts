/** The seven components added with handoff format 2: schema, semantics and recomputed answers. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkSidecar } from './check';
import { COMPONENTS, V2_ONLY } from './handoff-v1';

const sample = JSON.parse(
  readFileSync(
    resolve(__dirname, '../../../../../docs/guides/examples/extra-components.visual.json'),
    'utf8',
  ),
);
const bi = (a: string) => ({ 'uz-Latn': a, ru: a });

function codes(
  component: string,
  config: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  version = 2,
): string[] {
  const doc = {
    handoffVersion: version,
    trackSlug: 'school-maths',
    courseSlug: 'grade-5',
    chapterSlug: 'demo',
    assets: [
      {
        externalRef: 'extra-one',
        topicSlug: 'demo-topic',
        placement: 'topic_activity',
        prompt: bi('Savol'),
        mode: 'explore',
        component,
        config,
        ...extra,
      },
    ],
  };
  return checkSidecar(doc, 'x.visual.json', null)
    .issues.filter((i) => i.severity === 'error')
    .map((i) => i.code);
}
const answer = (value: number, unit?: string) => ({
  mode: 'answer',
  expectedAnswer: unit ? { value, unit } : { value },
});

describe('the seven handoff 2 components', () => {
  it('make 26 components, and the sample covers exactly the new seven', () => {
    expect(COMPONENTS).toHaveLength(26);
    expect(new Set(sample.assets.map((a: { component: string }) => a.component))).toEqual(
      new Set(V2_ONLY),
    );
    const r = checkSidecar(sample, 'extra', null);
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('are refused in handoff format 1', () => {
    expect(
      codes(
        'angle_relationships',
        { relation: 'supplementary', angle: 65, showMeasure: true },
        {},
        1,
      ),
    ).toContain('COMPONENT_NEEDS_V2');
  });

  it('data_chart: recomputes total, max, min, range, mean, value and difference', () => {
    const cats = [10, 4, 7, 7].map((v, i) => ({ label: bi(`k${i}`), value: v }));
    const ok = (ask: object, value: number) =>
      codes('data_chart', { chart: 'bar', categories: cats, ask }, answer(value));
    expect(ok({ type: 'total' }, 28)).toEqual([]);
    expect(ok({ type: 'max' }, 10)).toEqual([]);
    expect(ok({ type: 'min' }, 4)).toEqual([]);
    expect(ok({ type: 'range' }, 6)).toEqual([]);
    expect(ok({ type: 'mean' }, 7)).toEqual([]);
    expect(ok({ type: 'value', category: 2 }, 7)).toEqual([]);
    expect(ok({ type: 'difference', category: 0, other: 1 }, 6)).toEqual([]);
    expect(ok({ type: 'total' }, 29)).toContain('ANSWER_MISMATCH');
    expect(ok({ type: 'value' }, 7)).toContain('ASK_INCOMPLETE');
    expect(ok({ type: 'value', category: 9 }, 7)).toContain('ASK_OUT_OF_RANGE');
    expect(
      codes(
        'data_chart',
        { chart: 'bar', categories: cats },
        { mode: 'answer', expectedAnswer: { value: 1 } },
      ),
    ).toContain('ASK_REQUIRED');
    expect(
      codes('data_chart', { chart: 'bar', categories: cats, ask: { type: 'total' } }),
    ).toContain('ASK_ONLY_ANSWER');
  });

  it('data_chart: value labels (F-16/F-17) on bar and line charts, never writing the answer', () => {
    const cats = [450, 470, 610].map((v, i) => ({ label: bi(`k${i}`), value: v }));
    const chart = (ask: object, chartKind = 'bar') => ({
      chart: chartKind,
      categories: cats,
      ask,
      showValueLabels: true,
    });
    expect(codes('data_chart', chart({ type: 'total' }), answer(1530))).toEqual([]);
    expect(codes('data_chart', chart({ type: 'range' }, 'line'), answer(160))).toEqual([]);
    expect(codes('data_chart', chart({ type: 'value', category: 1 }), answer(470))).toContain(
      'ANSWER_SHOWN',
    );
    expect(codes('data_chart', chart({ type: 'max' }), answer(610))).toContain('ANSWER_SHOWN');
    expect(codes('data_chart', { chart: 'bar', categories: cats, showValueLabels: true })).toEqual(
      [],
    );
    expect(
      codes('data_chart', {
        chart: 'pictogram',
        iconValue: 10,
        categories: cats,
        showValueLabels: true,
      }),
    ).toContain('VALUE_LABELS_CHART');
  });

  it('data_chart: a pictogram is a whole number of icons', () => {
    const c = (v: number, icon?: number) => ({
      chart: 'pictogram',
      ...(icon ? { iconValue: icon } : {}),
      categories: [
        { label: bi('a'), value: v },
        { label: bi('b'), value: 10 },
      ],
    });
    expect(codes('data_chart', c(15, 5))).toEqual([]);
    expect(codes('data_chart', c(12, 5))).toContain('ICON_COUNT');
    expect(codes('data_chart', c(15))).toContain('ICON_VALUE_REQUIRED');
    expect(codes('data_chart', { ...c(15, 5), chart: 'bar' })).toContain('ICON_VALUE_NOT_ALLOWED');
  });

  it('coordinate_plot: coordinates, distances and the window', () => {
    const plot = (extra: object = {}) => ({
      xMin: -5,
      xMax: 5,
      yMin: -5,
      yMax: 5,
      showGrid: true,
      connect: false,
      points: [
        { label: 'A', x: -2, y: 3 },
        { label: 'B', x: 4, y: -1 },
      ],
      ...extra,
    });
    expect(codes('coordinate_plot', plot({ ask: { type: 'x', point: 0 } }), answer(-2))).toEqual(
      [],
    );
    expect(codes('coordinate_plot', plot({ ask: { type: 'y', point: 1 } }), answer(-1))).toEqual(
      [],
    );
    expect(
      codes(
        'coordinate_plot',
        plot({ ask: { type: 'distance_x', point: 0, other: 1 } }),
        answer(6),
      ),
    ).toEqual([]);
    expect(
      codes(
        'coordinate_plot',
        plot({ ask: { type: 'distance_y', point: 0, other: 1 } }),
        answer(4),
      ),
    ).toEqual([]);
    expect(
      codes(
        'coordinate_plot',
        plot({ ask: { type: 'distance_y', point: 0, other: 1 } }),
        answer(5),
      ),
    ).toContain('ANSWER_MISMATCH');
    expect(
      codes('coordinate_plot', plot({ ask: { type: 'distance_x', point: 0 } }), answer(6)),
    ).toContain('ASK_INCOMPLETE');
    expect(codes('coordinate_plot', plot({ points: [{ label: 'A', x: 9, y: 0 }] }))).toContain(
      'POINT_OUTSIDE',
    );
    expect(
      codes(
        'coordinate_plot',
        plot({
          points: [
            { label: 'A', x: 0, y: 0 },
            { label: 'A', x: 1, y: 1 },
          ],
        }),
      ),
    ).toContain('DUPLICATE_LABEL');
    expect(codes('coordinate_plot', plot({ connect: true }))).toContain('CONNECT_NEEDS_3');
    expect(
      codes(
        'coordinate_plot',
        plot({ xMin: 0, xMax: 1, yMin: 0, yMax: 1, points: [{ label: 'A', x: 1, y: 1 }] }),
      ),
    ).toEqual([]);
  });

  it('angle_relationships: complementary, supplementary and vertical pairs', () => {
    const rel = (relation: string, angle: number) => ({ relation, angle, showMeasure: true });
    expect(codes('angle_relationships', rel('complementary', 35), answer(55, 'degree'))).toEqual(
      [],
    );
    expect(codes('angle_relationships', rel('supplementary', 35), answer(145, 'degree'))).toEqual(
      [],
    );
    expect(
      codes('angle_relationships', rel('vertical_opposite', 35), answer(35, 'degree')),
    ).toEqual([]);
    expect(
      codes('angle_relationships', rel('vertical_adjacent', 35), answer(145, 'degree')),
    ).toEqual([]);
    expect(codes('angle_relationships', rel('complementary', 35), answer(145, 'degree'))).toContain(
      'ANSWER_MISMATCH',
    );
    expect(codes('angle_relationships', rel('complementary', 95))).toContain('ANGLE_TOO_BIG');
  });

  it('polygon_angles: missing, regular and sum', () => {
    expect(codes('polygon_angles', { kind: 'sum', sides: 6 }, answer(720, 'degree'))).toEqual([]);
    expect(codes('polygon_angles', { kind: 'regular', sides: 6 }, answer(120, 'degree'))).toEqual(
      [],
    );
    expect(codes('polygon_angles', { kind: 'regular', sides: 5 }, answer(108, 'degree'))).toEqual(
      [],
    );
    expect(
      codes(
        'polygon_angles',
        { kind: 'missing', sides: 3, knownAngles: [50, 60] },
        answer(70, 'degree'),
      ),
    ).toEqual([]);
    expect(codes('polygon_angles', { kind: 'missing', sides: 3, knownAngles: [50] })).toContain(
      'KNOWN_ANGLES_COUNT',
    );
    expect(
      codes('polygon_angles', { kind: 'missing', sides: 3, knownAngles: [100, 90] }),
    ).toContain('MISSING_ANGLE_INVALID');
    expect(codes('polygon_angles', { kind: 'sum', sides: 4, knownAngles: [90] })).toContain(
      'KNOWN_ANGLES_NOT_ALLOWED',
    );
    expect(codes('polygon_angles', { kind: 'sum', sides: 6 }, answer(360, 'degree'))).toContain(
      'ANSWER_MISMATCH',
    );
  });

  it('unit_conversion: exact results, and units that belong together', () => {
    const conv = (quantity: string, from: string, to: string, value: number) => ({
      quantity,
      from,
      to,
      value,
    });
    expect(codes('unit_conversion', conv('length', 'km', 'm', 2.5), answer(2500, 'm'))).toEqual([]);
    expect(codes('unit_conversion', conv('mass', 'kg', 'g', 0.75), answer(750, 'g'))).toEqual([]);
    expect(codes('unit_conversion', conv('volume', 'ml', 'l', 1500), answer(1.5, 'l'))).toEqual([]);
    expect(codes('unit_conversion', conv('time', 'h', 'min', 1.5), answer(90, 'min'))).toEqual([]);
    expect(codes('unit_conversion', conv('mass', 't', 'kg', 3), answer(3000, 'kg'))).toEqual([]);
    expect(codes('unit_conversion', conv('length', 'km', 'm', 2.5), answer(250, 'm'))).toContain(
      'ANSWER_MISMATCH',
    );
    expect(codes('unit_conversion', conv('length', 'kg', 'm', 2))).toContain('UNIT_UNKNOWN');
    expect(codes('unit_conversion', conv('length', 'm', 'm', 2))).toContain('SAME_UNIT');
  });

  it('rate_table: proportional rows and one blank in an answer exercise', () => {
    const t = (rows: object[]) => ({ quantityLabel: bi('kg'), totalLabel: bi('so‘m'), rows });
    expect(
      codes(
        'rate_table',
        t([
          { quantity: 2, total: 14000 },
          { quantity: 5, total: null },
        ]),
        answer(35000),
      ),
    ).toEqual([]);
    expect(
      codes(
        'rate_table',
        t([
          { quantity: 2, total: 14000 },
          { quantity: 5, total: null },
        ]),
        answer(30000),
      ),
    ).toContain('ANSWER_MISMATCH');
    expect(
      codes(
        'rate_table',
        t([
          { quantity: 2, total: 14000 },
          { quantity: 5, total: 36000 },
        ]),
      ),
    ).toContain('NOT_PROPORTIONAL');
    expect(
      codes(
        'rate_table',
        t([
          { quantity: 2, total: 14000 },
          { quantity: 5, total: 35000 },
        ]),
        answer(1),
      ),
    ).toContain('ONE_BLANK');
    expect(
      codes(
        'rate_table',
        t([
          { quantity: 2, total: 14000 },
          { quantity: 5, total: null },
        ]),
      ),
    ).toContain('BLANK_ONLY_ANSWER');
    expect(
      codes(
        'rate_table',
        t([
          { quantity: 2, total: null },
          { quantity: 5, total: null },
        ]),
      ),
    ).toContain('NO_KNOWN_ROW');
  });

  it('liquid_volume: the level sits on a tick and fits the container', () => {
    const v = (filled: number, ticks = 10) => ({
      shape: 'cylinder',
      capacity: 500,
      filled,
      unit: 'ml',
      ticks,
    });
    expect(codes('liquid_volume', v(350), answer(350, 'ml'))).toEqual([]);
    expect(codes('liquid_volume', v(350), answer(300, 'ml'))).toContain('ANSWER_MISMATCH');
    expect(codes('liquid_volume', v(520))).toContain('OVERFILLED');
    expect(codes('liquid_volume', v(333))).toContain('LEVEL_OFF_TICK');
  });

  it('bind deep places (chart values, plotted points, table cells) and cross-check the answer', () => {
    const gen = (component: string, config: object, extra: object) => ({
      handoffVersion: 2,
      trackSlug: 'school-maths',
      courseSlug: 'grade-5',
      chapterSlug: 'demo',
      assets: [
        {
          externalRef: 'deep-one',
          topicSlug: 'demo-topic',
          placement: 'topic_activity',
          prompt: bi('Savol {v}'),
          mode: 'answer',
          component,
          config,
          variables: { v: { int: [2, 9] } },
          ...extra,
        },
      ],
    });
    const run = (doc: object) =>
      checkSidecar(doc, 'x.visual.json', null)
        .issues.filter((i) => i.severity === 'error')
        .map((i) => i.code + (process.env.DBG ? ' ' + i.message : ''));
    const chart = (spec: string) =>
      gen(
        'data_chart',
        {
          chart: 'bar',
          categories: [
            { label: bi('a'), value: 5 },
            { label: bi('b'), value: 10 },
          ],
          ask: { type: 'total' },
        },
        {
          bindings: [{ path: '/categories/0/value', expr: 'v' }],
          responseSpec: { type: 'numeric', expr: spec },
        },
      );
    expect(run(chart('v + 10'))).toEqual([]);
    expect(run(chart('v + 11'))).toContain('BINDING_ANSWER_MISMATCH');
    const plot = (expr: string) =>
      gen(
        'coordinate_plot',
        {
          xMin: 0,
          xMax: 10,
          yMin: 0,
          yMax: 10,
          showGrid: true,
          connect: false,
          points: [
            { label: 'A', x: 1, y: 1 },
            { label: 'B', x: 5, y: 1 },
          ],
          ask: { type: 'distance_x', point: 0, other: 1 },
        },
        {
          bindings: [{ path: '/points/1/x', expr: 'v + 1' }],
          responseSpec: { type: 'numeric', expr },
        },
      );
    expect(run(plot('v'))).toEqual([]);
    expect(run(plot('v + 1'))).toContain('BINDING_ANSWER_MISMATCH');
    const table = gen(
      'rate_table',
      {
        quantityLabel: { 'uz-Latn': 'kg', ru: 'кг' },
        totalLabel: { 'uz-Latn': 'so‘m', ru: 'сум' },
        rows: [
          { quantity: 2, total: 20 },
          { quantity: 5, total: null },
        ],
      },
      {
        bindings: [{ path: '/rows/0/total', expr: '2 * v' }],
        responseSpec: { type: 'numeric', expr: '5 * v' },
      },
    );
    expect(run(table)).toEqual([]);
  });
});
