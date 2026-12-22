/**
 * Interactive lesson activities (PRD §5.2): fraction model, number line,
 * step-by-step solver and drag-and-drop. The lesson API passes each step's
 * `config` as the author wrote it in the studio (free JSON), so every parser
 * here accepts only what it understands and returns null for anything else;
 * the player then shows a neutral "not set up" note instead of breaking.
 *
 * Config formats (also shown as examples in the studio's step editor):
 *
 *   fraction_model  { "shape": "circle" | "bar" | "grid", "parts": 4, "target": [1, 4] }
 *   number_line     { "min": 0, "max": 1, "ticks": 8, "target": [3, 8] }   target may be a number
 *   step_solver     { "expression": "2/7 + 3/7" }                           a/b ± c/d
 *                or { "steps": [{ "prompt": "…" | { "uz-Latn": "…" }, "answer": "5/7" }] }
 *   drag_drop       { "targets": ["< 1/2", "> 1/2"],
 *                     "items": [{ "label": "1/3", "target": 0 }, { "label": "3/4", "target": 1 }] }
 *
 * Labels and prompts may be plain text or `{ "uz-Latn": …, "ru": …, "en": … }`.
 * Grading happens on the device: activities are for learning, not marks.
 */

/** A fraction as [numerator, denominator], denominator > 0. */
export type Frac = readonly [number, number];

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

export function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

export const lcm = (a: number, b: number) => Math.abs(a * b) / gcd(a, b);

export const sameValue = (a: Frac, b: Frac) => a[0] * b[1] === b[0] * a[1];

export function reduce([n, d]: Frac): Frac {
  const g = gcd(n, d);
  return [n / g, d / g];
}

function asFrac(v: unknown): Frac | null {
  if (Array.isArray(v) && v.length === 2 && isInt(v[0]) && isInt(v[1]) && v[1] > 0) {
    return [v[0], v[1]];
  }
  return null;
}

/** "5/7", "-3/4" or "2" (also with spaces); null for anything else. */
export function parseFraction(text: string): Frac | null {
  const m = /^\s*(-?\d{1,6})\s*(?:\/\s*(\d{1,6}))?\s*$/.exec(text);
  if (!m) return null;
  const d = m[2] === undefined ? 1 : Number(m[2]);
  return d === 0 ? null : [Number(m[1]), d];
}

export const formatFraction = ([n, d]: Frac) => (d === 1 ? String(n) : `${n}/${d}`);

/** Text that may be localised: picks the reader's language, then Uzbek, then any. */
export function localText(value: unknown, locale: string): string | null {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const map = value as Record<string, unknown>;
    for (const key of [locale, 'uz-Latn', ...Object.keys(map)]) {
      if (typeof map[key] === 'string' && map[key]) return map[key];
    }
  }
  return null;
}

const record = (config: unknown): Record<string, unknown> | null =>
  config && typeof config === 'object' && !Array.isArray(config)
    ? (config as Record<string, unknown>)
    : null;

// ── Fraction model ─────────────────────────────────────────

export interface FractionModel {
  shape: 'circle' | 'bar' | 'grid';
  parts: number;
  /** Null: free exploration, any shading is fine. */
  target: Frac | null;
}

export function parseFractionModel(config: unknown): FractionModel | null {
  const c = record(config);
  if (!c) return null;
  const parts = c.parts ?? 4;
  if (!isInt(parts) || parts < 2 || parts > 24) return null;
  const shape = c.shape ?? 'bar';
  if (shape !== 'circle' && shape !== 'bar' && shape !== 'grid') return null;
  const target = c.target === undefined ? null : asFrac(c.target);
  if (c.target !== undefined && (!target || target[0] < 0 || target[0] > target[1])) return null;
  // The target must be reachable with whole parts (1/2 of 4 parts is, 1/3 of 4 is not).
  if (target && (target[0] * parts) % target[1] !== 0) return null;
  return { shape, parts, target };
}

export type ShadeResult = 'correct' | 'too_many' | 'too_few';

export function checkShading(model: FractionModel, shaded: number): ShadeResult {
  if (!model.target) return 'correct';
  const cmp = shaded * model.target[1] - model.target[0] * model.parts;
  return cmp === 0 ? 'correct' : cmp > 0 ? 'too_many' : 'too_few';
}

// ── Number line ────────────────────────────────────────────

export interface NumberLine {
  min: number;
  max: number;
  /** Number of equal intervals between min and max. */
  ticks: number;
  /** The tick index that is the answer; null: free exploration. */
  answer: number | null;
}

export function parseNumberLine(config: unknown): NumberLine | null {
  const c = record(config);
  if (!c) return null;
  const min = c.min ?? 0;
  const max = c.max ?? 1;
  const ticks = c.ticks ?? 10;
  if (!isInt(min) || !isInt(max) || max <= min) return null;
  if (!isInt(ticks) || ticks < 1 || ticks > 40) return null;
  let answer: number | null = null;
  if (c.target !== undefined) {
    const target = typeof c.target === 'number' ? null : asFrac(c.target);
    // index = (value - min) * ticks / (max - min), computed exactly for fractions.
    const num = target
      ? (target[0] - min * target[1]) * ticks
      : typeof c.target === 'number'
        ? (c.target - min) * ticks
        : NaN;
    const den = target ? target[1] * (max - min) : max - min;
    const index = num / den;
    if (!Number.isInteger(index) || index < 0 || index > ticks) return null;
    answer = index;
  }
  return { min, max, ticks, answer };
}

/** The value at a tick, as a reduced fraction. */
export function tickValue(line: NumberLine, index: number): Frac {
  return reduce([line.min * line.ticks + index * (line.max - line.min), line.ticks]);
}

export type LineResult = 'correct' | 'left' | 'right';

/** "left": the answer is further left than the pick. */
export function checkTick(line: NumberLine, index: number): LineResult {
  if (line.answer === null || index === line.answer) return 'correct';
  return index > line.answer ? 'left' : 'right';
}

// ── Step solver ────────────────────────────────────────────

/** One step: a question, the answer, and an optional hint (each as a message or text). */
export interface SolverStep {
  prompt: Message;
  answer: Frac;
  /** The answer must be written in lowest terms (the "simplify" step). */
  reduced: boolean;
  hint: Message | null;
}

/** Either a dictionary key with values, or text the author wrote. */
export type Message = { key: string; values?: Record<string, string | number> } | { text: string };

export interface Solver {
  steps: SolverStep[];
  /** The whole solution, shown at the end ("2/7 + 3/7 = 5/7"); null for authored steps. */
  summary: string | null;
}

/** Builds the steps for "a/b + c/d" or "a/b - c/d". */
export function solverForExpression(expression: string): Solver | null {
  const m = /^\s*(\d{1,4})\s*\/\s*(\d{1,4})\s*([+-])\s*(\d{1,4})\s*\/\s*(\d{1,4})\s*$/.exec(
    expression,
  );
  if (!m) return null;
  const [a, b, op, c, d] = [Number(m[1]), Number(m[2]), m[3], Number(m[4]), Number(m[5])];
  if (b === 0 || d === 0) return null;
  const add = op === '+';
  const L = lcm(b, d);
  const a2 = (a * L) / b;
  const c2 = (c * L) / d;
  const n = add ? a2 + c2 : a2 - c2;
  const steps: SolverStep[] = [
    b === d
      ? {
          prompt: { key: 'solver.sameDenominator' },
          answer: [L, 1],
          reduced: false,
          hint: { key: 'solver.hintSame' },
        }
      : {
          prompt: { key: 'solver.commonDenominator' },
          answer: [L, 1],
          reduced: false,
          hint: { key: 'solver.hintLcm', values: { b, d } },
        },
    {
      prompt: { key: add ? 'solver.addNumerators' : 'solver.subtractNumerators', values: { d: L } },
      answer: [n, 1],
      reduced: false,
      hint:
        b === d
          ? { key: add ? 'solver.hintAddSame' : 'solver.hintSubSame', values: { a, c } }
          : { key: 'solver.hintConvert', values: { a, b, c, d, a2, c2, L } },
    },
  ];
  const result = reduce([n, L]);
  if (result[1] !== L) {
    steps.push({
      prompt: { key: 'solver.simplify', values: { f: `${n}/${L}` } },
      answer: result,
      reduced: true,
      hint: { key: 'solver.hintSimplify', values: { g: gcd(n, L) } },
    });
  }
  return {
    steps,
    summary: `${a}/${b} ${op} ${c}/${d} = ${formatFraction(result)}`,
  };
}

export function parseSolver(config: unknown, locale: string): Solver | null {
  const c = record(config);
  if (!c) return null;
  if (typeof c.expression === 'string') return solverForExpression(c.expression);
  if (!Array.isArray(c.steps) || c.steps.length === 0 || c.steps.length > 12) return null;
  const steps: SolverStep[] = [];
  for (const raw of c.steps) {
    const s = record(raw);
    const prompt = s && localText(s.prompt, locale);
    const answer = s && typeof s.answer === 'string' ? parseFraction(s.answer) : null;
    if (!s || !prompt || !answer) return null;
    const hint = localText(s.hint, locale);
    steps.push({
      prompt: { text: prompt },
      answer,
      reduced: false,
      hint: hint ? { text: hint } : null,
    });
  }
  return { steps, summary: null };
}

export function checkSolverStep(step: SolverStep, input: string): boolean {
  const given = parseFraction(input);
  if (!given || !sameValue(given, step.answer)) return false;
  if (!step.reduced) return true;
  const [n, d] = reduce(given);
  return n === given[0] && d === given[1];
}

// ── Drag and drop ──────────────────────────────────────────

export interface DragDrop {
  targets: string[];
  items: { label: string; target: number }[];
}

export function parseDragDrop(config: unknown, locale: string): DragDrop | null {
  const c = record(config);
  if (!c || !Array.isArray(c.targets) || !Array.isArray(c.items)) return null;
  const targets = c.targets.map((v) => localText(v, locale));
  if (targets.length < 2 || targets.length > 6 || targets.some((v) => !v)) return null;
  const items: DragDrop['items'] = [];
  for (const raw of c.items) {
    const item = record(raw);
    const label = item && localText(item.label, locale);
    if (!item || !label || !isInt(item.target) || item.target < 0) return null;
    if (item.target >= targets.length) return null;
    items.push({ label, target: item.target });
  }
  if (items.length < 1 || items.length > 12) return null;
  return { targets: targets as string[], items };
}

/** Indexes of the items that are placed in the wrong box (unplaced ones count as wrong). */
export function wrongPlacements(game: DragDrop, placed: readonly (number | null)[]): number[] {
  return game.items.flatMap((item, i) => (placed[i] === item.target ? [] : [i]));
}
