import { generate, Rational, templateBody } from '@mathpath/questions';
import { describe, expect, it } from 'vitest';
import { BINDABLE, BindingError, bindingProblems, checkInstances, materialize } from './bindings';
import { COMPONENTS } from './handoff-v1';

const body = templateBody.parse({
  variables: { a: { int: [1, 5] }, b: { int: [1, 5] }, d: { int: [7, 12] } },
  constraints: ['a + b < d'],
  stem: { 'uz-Latn': 'x' },
  answer: { kind: 'fraction', expr: '(a+b)/d' },
});
const model = { shape: 'circle', parts: 8, target: [3, 8] };
const bindings = [
  { path: '/parts', expr: 'd' },
  { path: '/target/0', expr: 'a + b' },
  { path: '/target/1', expr: 'd' },
];

describe('bindings', () => {
  it('names a bindable place for every component and no place twice', () => {
    expect(Object.keys(BINDABLE).sort()).toEqual([...COMPONENTS].sort());
    for (const places of Object.values(BINDABLE)) expect(new Set(places).size).toBe(places.length);
  });

  it('builds the config from the question numbers, leaving the rest as authored', () => {
    const c = materialize('fraction_model', model, bindings, { a: '2', b: '3', d: '9' });
    expect(c).toEqual({ shape: 'circle', parts: 9, target: [5, 9] });
    expect(model).toEqual({ shape: 'circle', parts: 8, target: [3, 8] }); // the authored config is not touched
  });

  it('reads fractions and does exact arithmetic', () => {
    const c = materialize(
      'number_line',
      { min: 0, max: 1, ticks: 4, target: 0.5 },
      [{ path: '/target', expr: 'a / b' }],
      { a: '1', b: '4' },
    );
    expect(c.target).toBe(0.25);
  });

  it('refuses unknown or repeated places and unknown variables before anything runs', () => {
    const problems = bindingProblems(
      'fraction_model',
      [
        { path: '/shape', expr: 'a' },
        { path: '/parts', expr: 'q' },
        { path: '/parts', expr: 'a' },
        { path: '/__proto__/x', expr: 'a' },
        { path: '/parts', expr: '1 +' },
      ],
      new Set(['a']),
    ).map((p) => p.code);
    expect(problems).toEqual(
      expect.arrayContaining([
        'BINDING_PATH',
        'BINDING_UNKNOWN_VARIABLE',
        'BINDING_DUPLICATE',
        'BINDING_EXPR',
      ]),
    );
    expect(
      bindingProblems('step_solver', [{ path: '/expression', expr: 'a' }], new Set(['a']))[0]!.code,
    ).toBe('BINDING_PATH');
  });

  it('refuses what the evaluator refuses: division by zero, functions it lacks, a yes/no result', () => {
    const run =
      (expr: string, path = '/parts') =>
      () =>
        materialize('fraction_model', model, [{ path, expr }], { a: '0', d: '9' });
    expect(run('d / a')).toThrow(BindingError);
    expect(run('sqrt(d)')).toThrow(BindingError);
    expect(run('d > 1')).toThrow(/not a number/);
    expect(() =>
      materialize('fraction_model', model, [{ path: '/parts', expr: 'process' }], {}),
    ).toThrow(BindingError);
  });

  it('refuses a result the component would not accept as authored', () => {
    expect(() =>
      materialize(
        'angle_explorer',
        { angle: 40, showMeasure: false },
        [{ path: '/angle', expr: 'a * 90' }],
        { a: '3' },
      ),
    ).toThrow(/BINDING_CONFIG_INVALID|angle/);
    try {
      materialize('fraction_model', model, [{ path: '/parts', expr: 'd' }], { d: '9' });
      throw new Error('should fail: target[1] no longer equals parts');
    } catch (error) {
      expect(error).toBeInstanceOf(BindingError);
    }
  });

  it('keeps picture and numbers together on 20 generated questions', () => {
    const { failures, checked } = checkInstances(
      {
        component: 'fraction_model',
        config: model,
        prompt: { 'uz-Latn': 'x', ru: 'x' },
        mode: 'display',
      },
      bindings,
      'numeric',
      body,
    );
    expect(checked).toBe(20);
    expect(failures).toEqual([]);
    // The same numbers drive the answer: the picture's shaded part is the stem's fraction.
    for (let i = 0; i < 20; i += 1) {
      const item = generate('numeric', body, `v2-${i}`);
      const c = materialize('fraction_model', model, bindings, item.params) as {
        parts: number;
        target: [number, number];
      };
      expect(c.parts).toBe(Number(item.params.d));
      expect(c.target[0]).toBe(Number(item.params.a) + Number(item.params.b));
      expect(
        Rational.parse((item.answerKey as { value: string }).value)!.equals(
          Rational.of(c.target[0], c.target[1]),
        ),
      ).toBe(true);
    }
  });

  it('reports the instances that cannot be drawn, with their numbers', () => {
    const { failures } = checkInstances(
      {
        component: 'fraction_model',
        config: model,
        prompt: { 'uz-Latn': 'x', ru: 'x' },
        mode: 'display',
      },
      [
        { path: '/parts', expr: 'd' },
        { path: '/target/0', expr: 'a + b + d' }, // larger than the whole
        { path: '/target/1', expr: 'd' },
      ],
      'numeric',
      body,
    );
    expect(failures).toHaveLength(20);
    expect(failures[0]!.params).toHaveProperty('d');
  });
});
