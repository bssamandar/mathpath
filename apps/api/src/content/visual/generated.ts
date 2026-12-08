/**
 * Handoff format 2: an exercise whose numbers are drawn per learner.
 *
 * The author gives `variables` and `constraints` (the question grammar),
 * optional `bindings` (see bindings.ts) and, for an `answer` exercise, a
 * `responseSpec`: the expression the answer is graded against. The server
 * draws the numbers once per issued instance; the stem, the picture and the
 * answer key are all made from them.
 */
import {
  type AnswerKey,
  check,
  generate,
  type Mark,
  type QuestionType,
  Rational,
  renderText,
  templateBody,
  type TemplateBody,
  type Value,
  evaluate,
  parse,
} from '@mathpath/questions';
import { z } from 'zod';
import { type Binding, BindingError, materialize } from './bindings';
import { bilingual, type ComponentName, type VisualAsset } from './handoff-v1';
import { expectedFor } from './semantics';

/** `variables` and `constraints` in exactly the grammar of question templates. */
export const generatorSchema = templateBody
  .pick({ variables: true, constraints: true })
  .refine((g) => Object.keys(g.variables).length > 0, { message: 'name at least one variable' });
export type Generator = z.infer<typeof generatorSchema>;

const expr = z.string().min(1).max(200);
const optionId = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(40);
/** A choice: right by a fixed flag, or by an expression of the drawn numbers (`correctWhen`). */
const option = z.strictObject({
  id: optionId,
  text: bilingual,
  correct: z.boolean().optional(),
  correctWhen: expr.optional(),
});
const orderItem = z.strictObject({ id: optionId, text: bilingual });

export const responseSpecSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('numeric'),
    expr,
    decimals: z.number().int().min(0).max(6).optional(),
    unit: z.string().min(1).max(20).optional(),
  }),
  z.strictObject({
    type: z.literal('fraction'),
    expr,
    accept: z
      .array(z.enum(['equivalent', 'mixed_number', 'decimal']))
      .max(3)
      .default(['equivalent']),
    requireSimplified: z.boolean().default(false),
    unit: z.string().min(1).max(20).optional(),
  }),
  z.strictObject({ type: z.literal('single_choice'), options: z.array(option).min(2).max(6) }),
  z.strictObject({ type: z.literal('multiple_choice'), options: z.array(option).min(2).max(8) }),
  /** The items are listed in the right order; learners see them shuffled. */
  z.strictObject({ type: z.literal('ordering'), items: z.array(orderItem).min(2).max(8) }),
  /** The component's own config holds the key (sorting, pairs, a figure to build). */
  z.strictObject({ type: z.literal('matching') }),
  z.strictObject({ type: z.literal('drag_drop') }),
  z.strictObject({ type: z.literal('geometry_construction') }),
]);
export type ResponseSpec = z.infer<typeof responseSpecSchema>;

const QUESTION_TYPE: QuestionType = 'numeric';

/** The template the question engine draws from: the generator plus the answer expression. */
export function generatorBody(generator: Generator, spec: ResponseSpec | null): TemplateBody {
  const answer =
    !spec || !(spec.type === 'numeric' || spec.type === 'fraction')
      ? { kind: 'number' as const, expr: '0' }
      : spec.type === 'numeric'
        ? { kind: 'number' as const, expr: spec.expr, decimals: spec.decimals }
        : {
            kind: 'fraction' as const,
            expr: spec.expr,
            accept: spec.accept,
            requireSimplified: spec.requireSimplified,
          };
  return templateBody.parse({
    variables: generator.variables,
    constraints: generator.constraints,
    stem: { 'uz-Latn': 'x' },
    answer,
  });
}

/** The unit that goes with a typed answer, when the spec has one. */
export const unitOf = (spec: ResponseSpec | null): string | undefined =>
  spec && (spec.type === 'numeric' || spec.type === 'fraction') ? spec.unit : undefined;

/** The component each keyed spec type belongs to. */
export const KEYED_SPEC: Record<string, ComponentName> = {
  matching: 'matching_pairs',
  drag_drop: 'drag_drop',
  geometry_construction: 'geometry_constructor',
};
export const CHOICE_TYPES = ['single_choice', 'multiple_choice', 'ordering'] as const;
export const isChoiceSpec = (spec: ResponseSpec | null): boolean =>
  !!spec && (CHOICE_TYPES as readonly string[]).includes(spec.type);

export interface Instance {
  params: Record<string, string>;
  answerKey: AnswerKey;
}

/** The same seed always gives the same instance. @throws TemplateError */
export function drawInstance(body: TemplateBody, seed: string): Instance {
  const item = generate(QUESTION_TYPE, body, seed);
  return { params: item.params, answerKey: item.answerKey };
}

const scopeOf = (params: Readonly<Record<string, string>>): Map<string, Value> => {
  const scope = new Map<string, Value>();
  for (const [name, text] of Object.entries(params)) {
    const value = Rational.parse(text);
    if (value) scope.set(name, value);
  }
  return scope;
};

/** The prompt with `{expression}` filled from the instance's numbers (all languages). */
export function renderPrompt(
  prompt: Record<string, string>,
  params: Readonly<Record<string, string>>,
): Record<string, string> {
  const scope = scopeOf(params);
  return Object.fromEntries(Object.entries(prompt).map(([k, v]) => [k, renderText(v, scope)]));
}

/** Marks a typed answer against the instance's key. */
export function markAnswer(key: AnswerKey, value: string): Mark {
  return check(key, { value });
}

export interface InstanceFailure {
  seed: string;
  params: Record<string, string>;
  code: string;
  message: string;
}

const SAMPLE = 20;

/**
 * Draws 20 instances (seeds `v2-0`..`v2-19`) and checks each: the picture can
 * be built, and for an answer exercise the answer the picture itself implies
 * (area of the drawn triangle, ...) equals the `responseSpec` answer. That is
 * the "picture, numbers and answer agree" proof; it needs a component that can
 * recompute an answer, otherwise `crossChecked` is false.
 */
export function checkGenerated(
  asset: Pick<VisualAsset, 'component' | 'config'>,
  generator: Generator,
  bindings: readonly Binding[] | null,
  spec: ResponseSpec | null,
  verify?: (params: Record<string, string>) => string | null,
): { failures: InstanceFailure[]; checked: number; crossChecked: boolean } {
  const body = generatorBody(generator, spec);
  const failures: InstanceFailure[] = [];
  let checked = 0;
  let crossChecked = false;
  for (let i = 0; i < SAMPLE; i += 1) {
    const seed = `v2-${i}`;
    let instance: Instance;
    try {
      instance = drawInstance(body, seed);
    } catch (error) {
      failures.push({ seed, params: {}, code: 'GENERATOR', message: (error as Error).message });
      continue;
    }
    checked += 1;
    const { params, answerKey } = instance;
    const bad = verify?.(params);
    if (bad) failures.push({ seed, params, code: 'CHOICE_INVALID', message: bad });
    try {
      const config = bindings?.length
        ? materialize(
            asset.component as ComponentName,
            asset.config,
            bindings,
            params,
            !!spec && !(spec.type in KEYED_SPEC),
          )
        : asset.config;
      if (
        spec &&
        (spec.type === 'numeric' || spec.type === 'fraction') &&
        answerKey.kind !== 'choice'
      ) {
        const drawn = expectedFor({ component: asset.component, config } as VisualAsset);
        if (drawn) {
          crossChecked = true;
          const asked = Rational.parse(answerKey.value)!;
          if (!drawn.value.equals(asked)) {
            failures.push({
              seed,
              params,
              code: 'BINDING_ANSWER_MISMATCH',
              message: `the picture gives ${drawn.value.toString()} but the responseSpec answer is ${asked.toString()}`,
            });
          } else if ((drawn.unit ?? undefined) !== (unitOf(spec) ?? undefined)) {
            failures.push({
              seed,
              params,
              code: 'UNIT_MISMATCH',
              message: `the picture's unit is ${drawn.unit ?? 'none'} but the responseSpec unit is ${unitOf(spec) ?? 'none'}`,
            });
          }
        }
      }
    } catch (error) {
      if (error instanceof BindingError)
        failures.push({ seed, params, code: error.code, message: error.message });
      else throw error;
    }
  }
  return { failures, checked, crossChecked };
}

/* ---------- parametric explore ---------- */

const paramName = z.string().regex(/^[a-z][a-z0-9]{0,11}$/);
const finite = z.number().min(-100_000).max(100_000);

/** Sliders and read-outs of an explore exercise: the learner moves a value, the picture follows. */
export const exploreSchema = z
  .strictObject({
    parameters: z
      .array(
        z.strictObject({
          name: paramName,
          label: bilingual,
          min: finite,
          max: finite,
          step: z.number().gt(0).max(100_000),
          initial: finite,
          unit: z.string().min(1).max(12).optional(),
        }),
      )
      .min(1)
      .max(4),
    readouts: z
      .array(
        z.strictObject({
          label: bilingual,
          expr,
          unit: z.string().min(1).max(20).optional(),
          decimals: z.number().int().min(0).max(4).default(2),
        }),
      )
      .max(4)
      .default([]),
  })
  .superRefine((e, ctx) => {
    const names = new Set<string>();
    e.parameters.forEach((p, i) => {
      const at = (key: string, message: string) =>
        ctx.addIssue({ code: 'custom', path: ['parameters', i, key], message });
      if (names.has(p.name)) at('name', `parameter ${p.name} is declared twice`);
      names.add(p.name);
      if (!(p.min < p.max)) at('max', 'max must be greater than min');
      else {
        const steps = (p.max - p.min) / p.step;
        if (steps > 200) at('step', 'a slider has at most 200 positions');
        if (!onGrid(p.min, p.max, p.step)) at('step', 'step must divide max - min exactly');
        if (p.initial < p.min || p.initial > p.max || !onGrid(p.min, p.initial, p.step))
          at('initial', 'initial must be a slider position between min and max');
      }
    });
  });
export type Explore = z.infer<typeof exploreSchema>;

/** True when `value - min` is a whole number of steps (exact arithmetic, so 0.1 steps work). */
function onGrid(min: number, value: number, step: number): boolean {
  const a = Rational.parse(String(min));
  const b = Rational.parse(String(value));
  const c = Rational.parse(String(step));
  if (!a || !b || !c) return false;
  return b.sub(a).div(c).isInteger();
}

export class ExploreError extends Error {
  constructor(
    readonly code: 'EXPLORE_VALUE' | 'EXPLORE_READOUT',
    message: string,
  ) {
    super(message);
  }
}

export interface ExploreResult {
  config: Record<string, unknown>;
  readouts: { label: Record<string, string>; value: string; unit?: string }[];
}

/** The picture and read-outs at slider values. Refuses a value that is not a slider position. */
export function exploreAt(
  component: ComponentName,
  config: Record<string, unknown>,
  bindings: readonly Binding[],
  explore: Explore,
  values: Readonly<Record<string, unknown>>,
): ExploreResult {
  const scope = new Map<string, Rational>();
  const params: Record<string, string> = {};
  for (const p of explore.parameters) {
    const v = values[p.name];
    if (
      typeof v !== 'number' ||
      !Number.isFinite(v) ||
      v < p.min ||
      v > p.max ||
      !onGrid(p.min, v, p.step)
    )
      throw new ExploreError(
        'EXPLORE_VALUE',
        `${p.name} must be a slider position between ${p.min} and ${p.max}`,
      );
    params[p.name] = String(v);
    scope.set(p.name, Rational.parse(String(v))!);
  }
  const picture = materialize(component, config, bindings, params, false);
  const readouts = explore.readouts.map((r) => {
    let value: Value;
    try {
      value = evaluate(parse(r.expr), scope);
    } catch (error) {
      throw new ExploreError(
        'EXPLORE_READOUT',
        error instanceof Error ? error.message : 'cannot compute',
      );
    }
    if (typeof value === 'boolean')
      throw new ExploreError('EXPLORE_READOUT', `${r.expr} is not a number`);
    const text = value
      .toDecimal(r.decimals)
      .replace(/(\.\d*?)0+$/, '$1')
      .replace(/\.$/, '');
    return { label: r.label, value: text, ...(r.unit ? { unit: r.unit } : {}) };
  });
  return { config: picture, readouts };
}

/** Slider positions tried at import: the corners, the middle and the start. */
function samplePositions(explore: Explore): Record<string, number>[] {
  const spots = (p: Explore['parameters'][number]) => {
    const n = Math.round((p.max - p.min) / p.step);
    return [...new Set([p.initial, p.min, p.max, p.min + Math.floor(n / 2) * p.step])];
  };
  let combos: Record<string, number>[] = [{}];
  for (const p of explore.parameters)
    combos = combos.flatMap((c) => spots(p).map((v) => ({ ...c, [p.name]: v })));
  return combos.slice(0, 64);
}

/** Every sampled slider position must give a valid picture and computable read-outs. */
export function checkExplore(
  component: ComponentName,
  config: Record<string, unknown>,
  bindings: readonly Binding[],
  explore: Explore,
): { code: string; message: string; values: Record<string, number> }[] {
  const failures: { code: string; message: string; values: Record<string, number> }[] = [];
  for (const values of samplePositions(explore)) {
    try {
      exploreAt(component, config, bindings, explore, values);
    } catch (error) {
      if (error instanceof BindingError || error instanceof ExploreError)
        failures.push({ code: error.code, message: error.message, values });
      else throw error;
    }
  }
  return failures;
}
