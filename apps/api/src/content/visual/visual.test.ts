/** Handoff format 1: the schema, the geometry and answer checks, and the shipped examples. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkSidecar, hasErrors } from './check';
import { COMPONENTS, V2_ONLY } from './handoff-v1';

const examples = (name: string) =>
  JSON.parse(readFileSync(resolve(__dirname, '../../../../../docs/guides/examples', name), 'utf8'));
const bi = (a: string, b = a) => ({ 'uz-Latn': a, ru: b });

/** One asset in a sidecar; returns the error codes. */
function codes(asset: Record<string, unknown>): string[] {
  const doc = {
    handoffVersion: 1,
    trackSlug: 'school-maths',
    courseSlug: 'grade-5',
    chapterSlug: 'demo',
    assets: [
      {
        externalRef: 'demo-asset-one',
        topicSlug: 'demo-topic',
        placement: 'topic_activity',
        prompt: bi('Savol', 'Вопрос'),
        mode: 'explore',
        ...asset,
      },
    ],
  };
  return checkSidecar(doc, 'x.visual.json', null)
    .issues.filter((i) => i.severity === 'error')
    .map((i) => i.code);
}

const triangle = (config: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  component: 'triangle_area',
  config: {
    base: 8,
    height: 6,
    apexOffset: 3,
    showGrid: true,
    showAltitude: true,
    unit: 'cm',
    ...config,
  },
  ...extra,
});

describe('the shipped examples', () => {
  it('check clean: the triangle sample from the handoff', () => {
    const r = checkSidecar(examples('triangle-area.visual.json'), 'triangle', null);
    expect(hasErrors(r.issues)).toBe(false);
    expect(r.assets).toHaveLength(1);
    expect(r.referencesChecked).toBe(false);
    expect(r.issues.map((i) => i.code)).toContain('REFERENCES_NOT_CHECKED');
  });

  it('cover the 19 handoff 1 components and pass', () => {
    const r = checkSidecar(examples('all-components.visual.json'), 'all', null);
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(new Set(r.assets.map((a) => a.component))).toEqual(
      new Set(COMPONENTS.filter((c) => !(V2_ONLY as readonly string[]).includes(c))),
    );
    expect(COMPONENTS).toHaveLength(26);
  });
});

describe('the chapter and sidecar pair', () => {
  it('checks clean together, with every link verified', () => {
    const chapter = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../../../../docs/guides/examples/sample-chapter.json'),
        'utf8',
      ),
    );
    const r = checkSidecar(examples('sample-chapter.visual.json'), 'pair', chapter);
    expect(r.issues).toEqual([]);
    expect(r.referencesChecked).toBe(true);
    expect(r.assets).toHaveLength(3);
  });
});

describe('structure', () => {
  it('rejects unknown fields at every level', () => {
    expect(codes({ ...triangle(), surprise: 1 })).toContain('UNKNOWN_FIELD');
    expect(codes(triangle({ colour: 'red' }))).toContain('UNKNOWN_FIELD');
    const doc = {
      handoffVersion: 1,
      trackSlug: 'a-b',
      courseSlug: 'a-b',
      chapterSlug: 'a-b',
      assets: [],
      extra: 1,
    };
    expect(checkSidecar(doc, 'f', null).issues.length).toBeGreaterThan(0);
  });

  it('rejects an unknown component and a missing config field', () => {
    expect(codes({ component: 'hologram', config: {} }).length).toBeGreaterThan(0);
    expect(codes({ component: 'triangle_area', config: { base: 8 } }).length).toBeGreaterThan(0);
  });

  it('keeps the placement rules', () => {
    expect(codes({ ...triangle(), placement: 'question_visual', mode: 'display' })).toContain(
      'SCHEMA',
    );
    expect(codes({ ...triangle(), placement: 'video_visual', mode: 'display' })).toContain(
      'SCHEMA',
    );
    expect(
      codes({ ...triangle(), placement: 'question_visual', questionRef: 'q-one', mode: 'explore' }),
    ).toContain('SCHEMA');
    expect(codes({ ...triangle(), questionRef: 'q-one' })).toContain('SCHEMA');
  });

  it('wants an expected answer exactly in answer mode', () => {
    expect(codes(triangle({}, { mode: 'answer' }))).toContain('SCHEMA');
    expect(codes(triangle({}, { expectedAnswer: { value: 24, unit: 'cm2' } }))).toContain('SCHEMA');
  });

  it('cannot grade by number what is not numeric', () => {
    const c = {
      component: 'drag_drop',
      mode: 'answer',
      expectedAnswer: { value: 1 },
      config: {
        items: [{ id: 'a', text: bi('A') }],
        targets: [{ id: 't', text: bi('T'), itemIds: ['a'] }],
      },
    };
    expect(codes(c)).toContain('SCHEMA');
  });

  it('does not shorten or accept bad external references', () => {
    expect(codes({ ...triangle(), externalRef: 'ab' })).toContain('EXTERNAL_REF_LENGTH');
    expect(codes({ ...triangle(), externalRef: 'x'.repeat(81) })).toContain('EXTERNAL_REF_LENGTH');
    expect(codes({ ...triangle(), externalRef: 'Not_Valid' })).toContain('SCHEMA');
  });

  it('reports two assets with one external reference', () => {
    const a = {
      externalRef: 'same-ref',
      topicSlug: 't-one',
      placement: 'topic_activity',
      prompt: bi('S', 'В'),
      mode: 'explore',
      ...triangle(),
    };
    const doc = {
      handoffVersion: 1,
      trackSlug: 'a-b',
      courseSlug: 'a-b',
      chapterSlug: 'a-b',
      assets: [a, a],
    };
    expect(checkSidecar(doc, 'f', null).issues.map((i) => i.code)).toContain(
      'DUPLICATE_EXTERNAL_REF',
    );
  });
});

describe('answers are recomputed, not trusted', () => {
  const answer = (component: string, config: object, value: number, unit?: string) =>
    codes({
      component,
      config,
      mode: 'answer',
      expectedAnswer: unit ? { value, unit } : { value },
    });

  it('triangle: 8 x 6 / 2 = 24 cm2 and 9 x 5 / 2 = 22.5', () => {
    expect(
      codes(triangle({}, { mode: 'answer', expectedAnswer: { value: 24, unit: 'cm2' } })),
    ).toEqual([]);
    expect(
      codes(
        triangle(
          { base: 9, height: 5 },
          { mode: 'answer', expectedAnswer: { value: 22.5, unit: 'cm2' } },
        ),
      ),
    ).toEqual([]);
    expect(
      codes(triangle({}, { mode: 'answer', expectedAnswer: { value: 48, unit: 'cm2' } })),
    ).toEqual(['ANSWER_MISMATCH']);
    expect(
      codes(triangle({}, { mode: 'answer', expectedAnswer: { value: 24, unit: 'cm' } })),
    ).toEqual(['UNIT_MISMATCH']);
  });

  it('triangle: an altitude outside the base does not change the area', () => {
    for (const apexOffset of [-4, 0, 8, 12])
      expect(
        codes(
          triangle({ apexOffset }, { mode: 'answer', expectedAnswer: { value: 24, unit: 'cm2' } }),
        ),
      ).toEqual([]);
  });

  it('composite area adds or cuts half of width x height', () => {
    const c = { rectangleWidth: 6, rectangleHeight: 4, triangleHeight: 3, unit: 'cm' };
    expect(answer('composite_area', { ...c, layout: 'attached' }, 33, 'cm2')).toEqual([]);
    expect(answer('composite_area', { ...c, layout: 'cutout' }, 15, 'cm2')).toEqual([]);
    expect(answer('composite_area', { ...c, layout: 'cutout' }, 33, 'cm2')).toEqual([
      'ANSWER_MISMATCH',
    ]);
    expect(
      answer('composite_area', { ...c, layout: 'cutout', triangleHeight: 5 }, 14, 'cm2'),
    ).toContain('CUTOUT_OUTSIDE');
  });

  it('place value: the answer is the number itself and is now recomputed', () => {
    const c = { number: 7004035, showExpanded: true };
    expect(answer('place_value', c, 7004035)).toEqual([]);
    expect(answer('place_value', c, 7004053)).toEqual(['ANSWER_MISMATCH']);
    const warnings = checkSidecar(
      {
        handoffVersion: 1,
        trackSlug: 'school-maths',
        courseSlug: 'grade-5',
        chapterSlug: 'demo',
        assets: [
          {
            externalRef: 'demo-place-value',
            topicSlug: 'demo-topic',
            placement: 'topic_activity',
            prompt: bi('Savol', 'Вопрос'),
            mode: 'answer',
            component: 'place_value',
            config: c,
            expectedAnswer: { value: 7004035 },
          },
        ],
      },
      'x.visual.json',
      null,
    ).issues.filter((i) => i.code === 'ANSWER_NOT_VERIFIED');
    expect(warnings).toEqual([]);
  });

  it('cube volume, including 1x1x1 and 10x10x10', () => {
    expect(answer('cube_volume', { length: 1, width: 1, height: 1, unit: 'm' }, 1, 'm3')).toEqual(
      [],
    );
    expect(
      answer('cube_volume', { length: 10, width: 10, height: 10, unit: 'cm' }, 1000, 'cm3'),
    ).toEqual([]);
    expect(
      answer('cube_volume', { length: 4, width: 3, height: 2, unit: 'cm' }, 20, 'cm3'),
    ).toEqual(['ANSWER_MISMATCH']);
  });

  it('fractions are exact', () => {
    expect(
      answer('fraction_operation', { a: 1, b: 4, c: 1, d: 2, operation: 'add' }, 0.75),
    ).toEqual([]);
    expect(
      answer('fraction_operation', { a: 2, b: 3, c: 1, d: 3, operation: 'multiply' }, 2 / 9),
    ).toEqual([]);
    expect(answer('fraction_operation', { a: 1, b: 4, c: 1, d: 2, operation: 'add' }, 0.7)).toEqual(
      ['ANSWER_MISMATCH'],
    );
    expect(
      answer('fraction_operation', { a: 1, b: 4, c: 1, d: 2, operation: 'subtract' }, -0.25),
    ).toContain('NEGATIVE_RESULT');
    expect(
      answer('fraction_operation', { a: 3, b: 4, c: 1, d: 2, operation: 'divide' }, 1.5),
    ).toEqual([]);
  });

  it('decimal grid, percentage, average, angles, step solver', () => {
    expect(answer('decimal_grid', { filled: 35, parts: 100 }, 0.35)).toEqual([]);
    expect(answer('decimal_grid', { filled: 101, parts: 100 }, 1.01)).toContain('FILLED_TOO_BIG');
    expect(answer('percentage_grid', { percent: 0 }, 0)).toEqual([]);
    expect(answer('percentage_grid', { percent: 100 }, 100)).toEqual([]);
    expect(answer('percentage_grid', { percent: 35 }, 53)).toEqual(['ANSWER_MISMATCH']);
    expect(answer('average_balance', { values: [4, 8, 6] }, 6)).toEqual([]);
    expect(answer('average_balance', { values: [1, 2] }, 1.5)).toEqual([]);
    expect(answer('angle_explorer', { angle: 90, showMeasure: true }, 90, 'degree')).toEqual([]);
    expect(answer('angle_explorer', { angle: 0, showMeasure: true }, 0, 'degree')).toEqual([]);
    expect(answer('protractor', { angle: 75, showMeasure: false }, 75, 'degree')).toEqual([]);
    expect(answer('step_solver', { expression: '2 + 3 * (4 - 1)' }, 11)).toEqual([]);
    expect(answer('step_solver', { expression: '2 + 3 * (4 - 1)' }, 15)).toEqual([
      'ANSWER_MISMATCH',
    ]);
    expect(answer('step_solver', { expression: '1 / 0' }, 0)).toContain('EXPRESSION_INVALID');
    expect(answer('step_solver', { expression: 'sqrt(4)' }, 2)).toContain('EXPRESSION_INVALID');
  });

  it('number line: target inside the line and on a tick', () => {
    expect(answer('number_line', { min: 0, max: 10, ticks: 10, target: 7 }, 7)).toEqual([]);
    expect(answer('number_line', { min: 0, max: 10, ticks: 10, target: 11 }, 11)).toContain(
      'TARGET_OUT_OF_RANGE',
    );
    expect(answer('number_line', { min: 0, max: 10, ticks: 4, target: 3 }, 3)).toContain(
      'TARGET_OFF_TICK',
    );
    expect(answer('number_line', { min: 5, max: 5, ticks: 4 }, 5)).toContain('RANGE_INVALID');
  });

  it('warns, without failing, when a rounded value stands for a repeating fraction', () => {
    const doc = {
      handoffVersion: 1,
      trackSlug: 'a-b',
      courseSlug: 'a-b',
      chapterSlug: 'a-b',
      assets: [
        {
          externalRef: 'third-ref',
          topicSlug: 't-one',
          placement: 'topic_activity',
          prompt: bi('S', 'В'),
          mode: 'answer',
          component: 'fraction_operation',
          config: { a: 1, b: 3, c: 0 + 1, d: 3, operation: 'multiply' },
          expectedAnswer: { value: 0.1111111 },
        },
      ],
    };
    const r = checkSidecar(doc, 'f', null);
    expect(hasErrors(r.issues)).toBe(false);
    expect(r.issues.map((i) => i.code)).toContain('ANSWER_ROUNDED');
  });
});

describe('shapes must be the shape they claim', () => {
  const ctor = (shape: string, points: number[][], tolerance = 0.1) =>
    codes({ component: 'geometry_constructor', config: { shape, points, tolerance } });

  it('accepts a valid parallelogram, rhombus, trapezoid and triangle', () => {
    expect(
      ctor('parallelogram', [
        [0, 0],
        [4, 0],
        [5, 3],
        [1, 3],
      ]),
    ).toEqual([]);
    expect(
      ctor('rhombus', [
        [0, 0],
        [5, 0],
        [8, 4],
        [3, 4],
      ]),
    ).toEqual([]);
    expect(
      ctor('trapezoid', [
        [0, 0],
        [6, 0],
        [4, 3],
        [1, 3],
      ]),
    ).toEqual([]);
    expect(
      ctor('triangle', [
        [0, 0],
        [4, 0],
        [1, 3],
      ]),
    ).toEqual([]);
  });

  it('rejects wrong point counts, duplicates, collinear and crossing shapes', () => {
    expect(
      ctor('triangle', [
        [0, 0],
        [4, 0],
        [1, 3],
        [2, 2],
      ]),
    ).toContain('POINT_COUNT');
    expect(
      ctor('parallelogram', [
        [0, 0],
        [4, 0],
        [5, 3],
      ]),
    ).toContain('POINT_COUNT');
    expect(
      ctor('triangle', [
        [0, 0],
        [0, 0],
        [1, 3],
      ]),
    ).toContain('SHAPE_INVALID');
    expect(
      ctor('triangle', [
        [0, 0],
        [2, 2],
        [4, 4],
      ]),
    ).toContain('SHAPE_INVALID');
    expect(
      ctor('parallelogram', [
        [0, 0],
        [4, 3],
        [4, 0],
        [0, 3],
      ]),
    ).toContain('SHAPE_INVALID');
  });

  it('rejects a parallelogram that is a trapezoid, a rhombus with unequal sides, a parallelogram called a trapezoid', () => {
    expect(
      ctor('parallelogram', [
        [0, 0],
        [6, 0],
        [4, 3],
        [1, 3],
      ]),
    ).toContain('SHAPE_INVALID');
    expect(
      ctor('rhombus', [
        [0, 0],
        [4, 0],
        [5, 3],
        [1, 3],
      ]),
    ).toContain('SHAPE_INVALID');
    expect(
      ctor('trapezoid', [
        [0, 0],
        [4, 0],
        [5, 3],
        [1, 3],
      ]),
    ).toContain('SHAPE_INVALID');
  });

  it('quadrilateral explorer: rhombus sides and trapezoid tops', () => {
    const q = (config: object) => codes({ component: 'quadrilateral_explorer', config });
    expect(q({ shape: 'rhombus', base: 5, height: 4, offset: 3 })).toEqual([]);
    expect(q({ shape: 'rhombus', base: 5, height: 4, offset: 2 })).toContain('RHOMBUS_SIDES');
    expect(q({ shape: 'trapezoid', base: 6, height: 3, offset: 1, topBase: 3 })).toEqual([]);
    expect(q({ shape: 'trapezoid', base: 6, height: 3, offset: 1, topBase: 6 })).toContain(
      'TRAPEZOID_IS_PARALLELOGRAM',
    );
    expect(q({ shape: 'trapezoid', base: 6, height: 3, offset: 1 })).toContain('TOP_BASE_REQUIRED');
    expect(q({ shape: 'parallelogram', base: 6, height: 3, offset: 1, topBase: 3 })).toContain(
      'TOP_BASE_NOT_ALLOWED',
    );
  });
});

describe('models with ids', () => {
  const dd = (items: unknown[], targets: unknown[]) =>
    codes({ component: 'drag_drop', config: { items, targets } });
  const item = (id: string) => ({ id, text: bi(id) });
  const target = (id: string, itemIds: string[]) => ({ id, text: bi(id), itemIds });

  it('drag and drop: every item has exactly one target', () => {
    expect(dd([item('a'), item('b')], [target('t1', ['a']), target('t2', ['b'])])).toEqual([]);
    expect(dd([item('a'), item('a')], [target('t1', ['a'])])).toContain('DUPLICATE_ID');
    expect(
      dd(
        [item('a')],
        [target('t1', ['a']), target('t1', [])].slice(0, 1).concat([target('t1', ['a'])]),
      ),
    ).toContain('DUPLICATE_ID');
    expect(dd([item('a')], [target('t1', ['zzz'])])).toContain('UNKNOWN_ITEM');
    expect(dd([item('a'), item('b')], [target('t1', ['a'])])).toContain('ITEM_WITHOUT_TARGET');
    expect(dd([item('a')], [target('t1', ['a']), target('t2', ['a'])])).toContain(
      'ITEM_IN_TWO_TARGETS',
    );
  });

  it('matching pairs must be unambiguous', () => {
    const pair = (l: string, r: string) => ({ left: bi(l), right: bi(r) });
    expect(
      codes({
        component: 'matching_pairs',
        config: { pairs: [pair('1/2', '0,5'), pair('1/4', '0,25')] },
      }),
    ).toEqual([]);
    expect(
      codes({
        component: 'matching_pairs',
        config: { pairs: [pair('1/2', '0,5'), pair('1/2', '0,25')] },
      }),
    ).toContain('AMBIGUOUS_MATCH');
  });

  it('3D cubes must not repeat and fraction models must be consistent', () => {
    expect(
      codes({
        component: 'geometry_3d',
        config: {
          cubes: [
            [0, 0, 0],
            [0, 0, 0],
          ],
          view: 'top',
        },
      }),
    ).toContain('DUPLICATE_CUBE');
    expect(
      codes({ component: 'fraction_model', config: { shape: 'bar', parts: 5, target: [2, 4] } }),
    ).toContain('DENOMINATOR_MISMATCH');
    expect(
      codes({ component: 'fraction_model', config: { shape: 'bar', parts: 5, target: [6, 5] } }),
    ).toContain('NUMERATOR_TOO_BIG');
    expect(
      codes({ component: 'fraction_model', config: { shape: 'bar', parts: 5, target: [0, 5] } }),
    ).toEqual([]);
    expect(
      codes({ component: 'fraction_model', config: { shape: 'bar', parts: 5, target: [5, 5] } }),
    ).toEqual([]);
  });
});
