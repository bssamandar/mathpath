/**
 * Handoff format 2: a picture that follows the numbers of a generated question.
 *
 * One source of truth: the question generator picks the variables once, and
 * the picture's config is built from those same values with the exact
 * evaluator of `@mathpath/questions` (no eval, no functions beyond its
 * allowlist). A binding names one scalar place in the config and an
 * expression; everything else in the config stays as authored.
 */
import {
  type Node,
  ExpressionError,
  evaluate,
  generate,
  parse,
  Rational,
  type TemplateBody,
  type QuestionType,
  variablesOf,
} from '@mathpath/questions';
import { z } from 'zod';
import { CONFIGS, type ComponentName, type VisualAsset } from './handoff-v1';
import { semanticProblems } from './semantics';

/** Scalar places of each config a binding may write. Anything else is refused. */
export const BINDABLE: Record<ComponentName, readonly string[]> = {
  place_value: ['/number'],
  number_line: ['/min', '/max', '/ticks', '/target'],
  fraction_model: ['/parts', '/target/0', '/target/1'],
  fraction_operation: ['/a', '/b', '/c', '/d'],
  decimal_grid: ['/filled', '/parts'],
  step_solver: [],
  drag_drop: [],
  matching_pairs: [],
  triangle_area: ['/base', '/height', '/apexOffset'],
  composite_area: ['/rectangleWidth', '/rectangleHeight', '/triangleHeight'],
  cube_volume: ['/length', '/width', '/height'],
  geometry_3d: [],
  ratio_bar: ['/unitValue', '/parts/0', '/parts/1', '/parts/2'],
  percentage_grid: ['/percent'],
  average_balance: Array.from({ length: 12 }, (_, i) => `/values/${i}`),
  angle_explorer: ['/angle'],
  protractor: ['/angle'],
  geometry_constructor: [
    '/tolerance',
    ...Array.from({ length: 4 }, (_, i) => [`/points/${i}/0`, `/points/${i}/1`]).flat(),
  ],
  quadrilateral_explorer: ['/base', '/height', '/offset', '/topBase'],
  data_chart: Array.from({ length: 12 }, (_, i) => `/categories/${i}/value`),
  coordinate_plot: Array.from({ length: 10 }, (_, i) => [
    `/points/${i}/x`,
    `/points/${i}/y`,
  ]).flat(),
  angle_relationships: ['/angle'],
  polygon_angles: ['/sides', ...Array.from({ length: 7 }, (_, i) => `/knownAngles/${i}`)],
  unit_conversion: ['/value'],
  rate_table: Array.from({ length: 6 }, (_, i) => [
    `/rows/${i}/quantity`,
    `/rows/${i}/total`,
  ]).flat(),
  liquid_volume: ['/capacity', '/filled', '/ticks'],
};

export const bindingSchema = z.strictObject({
  path: z.string().max(40),
  expr: z.string().min(1).max(200),
});
export type Binding = z.infer<typeof bindingSchema>;
export const bindingList = z.array(bindingSchema).min(1).max(12);

export class BindingError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly path?: string,
  ) {
    super(message);
  }
}

/** A rational as the nearest JSON number, or null when it does not fit. */
function toNumber(r: Rational): number | null {
  const n = Number(r.num) / Number(r.den);
  return Number.isFinite(n) ? n : null;
}

const SAFE = /^(\/([A-Za-z]+|\d{1,2})){1,3}$/;

function setAt(root: Record<string, unknown>, path: string, value: number): void {
  const parts = path.split('/').slice(1);
  let cursor: unknown = root;
  for (const part of parts.slice(0, -1)) {
    if (typeof cursor !== 'object' || cursor === null || !Object.hasOwn(cursor, part)) {
      throw new BindingError('BINDING_PATH', `the config has nothing at ${path}`, path);
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  const last = parts[parts.length - 1]!;
  if (typeof cursor !== 'object' || cursor === null || !Object.hasOwn(cursor, last)) {
    // `topBase` is optional, so a binding may create it; no other key may appear.
    if (!(last === 'topBase' && parts.length === 1)) {
      throw new BindingError('BINDING_PATH', `the config has nothing at ${path}`, path);
    }
  }
  (cursor as Record<string, unknown>)[last] = value;
}

/** Binding problems that do not need a generated instance. */
export function bindingProblems(
  component: ComponentName,
  bindings: readonly Binding[],
  variables: ReadonlySet<string> | null,
): { path: string; code: string; message: string }[] {
  const out: { path: string; code: string; message: string }[] = [];
  const allowed = BINDABLE[component];
  const seen = new Set<string>();
  bindings.forEach((b, i) => {
    const at = `/bindings/${i}`;
    if (!SAFE.test(b.path) || !allowed.includes(b.path)) {
      out.push({
        path: `${at}/path`,
        code: 'BINDING_PATH',
        message: `${component} cannot bind "${b.path}"; allowed: ${allowed.join(', ') || 'none'}`,
      });
    }
    if (seen.has(b.path))
      out.push({
        path: `${at}/path`,
        code: 'BINDING_DUPLICATE',
        message: `"${b.path}" is bound twice`,
      });
    seen.add(b.path);
    let tree: Node;
    try {
      tree = parse(b.expr);
    } catch (error) {
      out.push({
        path: `${at}/expr`,
        code: 'BINDING_EXPR',
        message: error instanceof ExpressionError ? error.message : 'the expression cannot be read',
      });
      return;
    }
    if (variables) {
      for (const name of variablesOf(tree)) {
        if (!variables.has(name))
          out.push({
            path: `${at}/expr`,
            code: 'BINDING_UNKNOWN_VARIABLE',
            message: `the question has no variable "${name}"`,
          });
      }
    }
  });
  return out;
}

/**
 * The config for one generated question: the authored values with every
 * binding evaluated on that question's variables.
 * @throws BindingError (division by zero, a result that is not a number, a path that does not exist).
 */
export function materialize(
  component: ComponentName,
  config: Record<string, unknown>,
  bindings: readonly Binding[],
  params: Readonly<Record<string, string>>,
  /** The exercise is an `answer` exercise (its config may then carry `ask`, a blank cell, ...). */
  answering = false,
): Record<string, unknown> {
  const scope = new Map<string, Rational>();
  for (const [name, text] of Object.entries(params)) {
    const value = Rational.parse(text);
    if (value) scope.set(name, value);
  }
  const out = structuredClone(config);
  for (const b of bindings) {
    if (!BINDABLE[component].includes(b.path) || !SAFE.test(b.path)) {
      throw new BindingError('BINDING_PATH', `"${b.path}" is not bindable`, b.path);
    }
    let value;
    try {
      value = evaluate(parse(b.expr), scope);
    } catch (error) {
      throw new BindingError(
        'BINDING_EVAL',
        error instanceof ExpressionError ? error.message : 'the expression failed',
        b.path,
      );
    }
    if (typeof value === 'boolean')
      throw new BindingError('BINDING_NOT_NUMBER', `${b.expr} is not a number`, b.path);
    const n = toNumber(value);
    if (n === null) throw new BindingError('BINDING_NOT_NUMBER', `${b.expr} is too large`, b.path);
    setAt(out, b.path, n);
  }
  // The result must be a config this component accepts, exactly as an authored one:
  // its shape, and then the rules that depend on several fields (a target inside the range, ...).
  const parsed = CONFIGS[component].safeParse(out);
  if (!parsed.success) {
    const first = parsed.error.issues[0]!;
    throw new BindingError(
      'BINDING_CONFIG_INVALID',
      `${first.path.join('/') || 'config'}: ${first.message}`,
      b0(bindings),
    );
  }
  const wrong = semanticProblems({
    component,
    config: parsed.data,
    placement: answering ? 'topic_activity' : 'question_visual',
    mode: answering ? 'answer' : 'display',
  } as unknown as VisualAsset).find((p) => p.severity === 'error');
  if (wrong) {
    throw new BindingError('BINDING_SEMANTIC', `${wrong.path}: ${wrong.message}`, b0(bindings));
  }
  return parsed.data as Record<string, unknown>;
}
const b0 = (bindings: readonly Binding[]) => bindings[0]?.path;

export interface InstanceFailure {
  seed: string;
  params: Record<string, string>;
  code: string;
  message: string;
}

/** How many generated questions a binding set is tried on before it is accepted. */
export const SAMPLE_SIZE = 20;

/**
 * Builds the picture of {@link SAMPLE_SIZE} generated questions (seeds
 * `v2-0`..`v2-19`, the generator is deterministic) and reports each one that
 * cannot be drawn. The semantic checks of the component run on every result.
 */
export function checkInstances(
  asset: Pick<VisualAsset, 'component' | 'config' | 'prompt' | 'mode'>,
  bindings: readonly Binding[],
  type: QuestionType,
  body: TemplateBody,
): { failures: InstanceFailure[]; checked: number } {
  const failures: InstanceFailure[] = [];
  let checked = 0;
  for (let i = 0; i < SAMPLE_SIZE; i += 1) {
    const seed = `v2-${i}`;
    let params: Record<string, string>;
    try {
      params = generate(type, body, seed).params;
    } catch (error) {
      failures.push({
        seed,
        params: {},
        code: 'GENERATOR',
        message: String((error as Error).message),
      });
      continue;
    }
    checked += 1;
    try {
      const config = materialize(asset.component as ComponentName, asset.config, bindings, params);
      const problems = semanticProblems({
        ...asset,
        config,
        placement: 'question_visual',
      } as VisualAsset).filter((p) => p.severity === 'error');
      if (problems[0])
        failures.push({
          seed,
          params,
          code: problems[0].code,
          message: `${problems[0].path}: ${problems[0].message}`,
        });
    } catch (error) {
      if (error instanceof BindingError)
        failures.push({ seed, params, code: error.code, message: error.message });
      else throw error;
    }
  }
  return { failures, checked };
}
