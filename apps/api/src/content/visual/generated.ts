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
} from '@mathpath/questions';
import { z } from 'zod';
import { type Binding, BindingError, materialize } from './bindings';
import type { ComponentName, VisualAsset } from './handoff-v1';
import { expectedFor } from './semantics';

/** `variables` and `constraints` in exactly the grammar of question templates. */
export const generatorSchema = templateBody
  .pick({ variables: true, constraints: true })
  .refine((g) => Object.keys(g.variables).length > 0, { message: 'name at least one variable' });
export type Generator = z.infer<typeof generatorSchema>;

const expr = z.string().min(1).max(200);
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
]);
export type ResponseSpec = z.infer<typeof responseSpecSchema>;

const QUESTION_TYPE: QuestionType = 'numeric';

/** The template the question engine draws from: the generator plus the answer expression. */
export function generatorBody(generator: Generator, spec: ResponseSpec | null): TemplateBody {
  const answer = !spec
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
    try {
      const config = bindings?.length
        ? materialize(asset.component as ComponentName, asset.config, bindings, params)
        : asset.config;
      if (spec && answerKey.kind !== 'choice') {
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
          } else if ((drawn.unit ?? undefined) !== (spec.unit ?? undefined)) {
            failures.push({
              seed,
              params,
              code: 'UNIT_MISMATCH',
              message: `the picture's unit is ${drawn.unit ?? 'none'} but the responseSpec unit is ${spec.unit ?? 'none'}`,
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
