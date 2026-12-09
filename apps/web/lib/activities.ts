import { groupDigits } from './number-format';

/**
 * Interactive exercises on the learner side (docs/interactive-upgrade.md).
 * Pure helpers for drawing; the server decides what is correct.
 */

export interface Activity {
  revisionId: string;
  ref: string;
  component: string;
  mode: 'explore' | 'answer' | 'display';
  kind:
    | 'number'
    | 'drag_drop'
    | 'matching'
    | 'construct'
    | 'explore'
    | 'choice'
    | 'multi'
    | 'order';
  /** Choice, multiple-choice and ordering: ids and text in this learner's order. */
  options?: { id: string; text: string }[];
  supported: boolean;
  prompt: string;
  config: Record<string, unknown>;
  unit: string | null;
  done: boolean;
  /** Set when the numbers are drawn per learner: attempts must name this instance. */
  instanceId?: string;
  /** A parametric explore exercise: sliders and read-outs. */
  explore?: ExploreState;
}

export interface ExploreState {
  parameters: {
    name: string;
    label: string;
    min: number;
    max: number;
    step: number;
    value: number;
    unit?: string;
  }[];
  readouts: { label: string; value: string; unit?: string }[];
}

export interface Grade {
  correct: boolean | null;
  reason?: 'format' | 'unit' | 'not_simplified' | 'form';
  triesLeft: number;
}

/**
 * Unit names as a pupil reads them: Uzbek schools write "sm", Russian ones
 * "см". Content stores the international code (cm, ml, ...); English and any
 * unknown code are shown as stored.
 */
const UNIT_NAMES: Partial<Record<string, Record<string, string>>> = {
  'uz-Latn': { cm: 'sm', h: 'soat', s: 'sek' },
  ru: {
    mm: 'мм',
    cm: 'см',
    dm: 'дм',
    m: 'м',
    km: 'км',
    g: 'г',
    kg: 'кг',
    t: 'т',
    ml: 'мл',
    l: 'л',
    s: 'с',
    min: 'мин',
    h: 'ч',
  },
};

/** "cm2" is shown as "cm²" ("sm²" in Uzbek, "см²" in Russian), "degree" as "°". */
export function unitLabel(unit: string, locale = 'en'): string {
  if (unit === 'degree') return '°';
  const power = /([23])$/.exec(unit)?.[1];
  const base = power ? unit.slice(0, -1) : unit;
  const name = UNIT_NAMES[locale]?.[base] ?? base;
  return name + (power === '2' ? '²' : power === '3' ? '³' : '');
}

/** A number as written in the reader's language: see lib/number-format.ts. */
export { formatNumber } from './number-format';

/** Positions of the ticks of a number line, from 0 (left) to 1 (right), with their values. */
export function lineTicks(
  min: number,
  max: number,
  ticks: number,
): { at: number; value: number }[] {
  const out: { at: number; value: number }[] = [];
  for (let i = 0; i <= ticks; i += 1) {
    const at = i / ticks;
    out.push({ at, value: Number((min + (max - min) * at).toPrecision(12)) });
  }
  return out;
}

/** The slice outline of one part of a circle, as an SVG path. Part 0 starts at the top. */
export function slicePath(index: number, parts: number, r: number, cx: number, cy: number): string {
  const angle = (i: number) => (i / parts) * 2 * Math.PI - Math.PI / 2;
  const [a0, a1] = [angle(index), angle(index + 1)];
  const p = (a: number) =>
    `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  if (parts === 1)
    return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`;
  return `M ${cx} ${cy} L ${p(a0)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)} Z`;
}

/**
 * Where the triangle's corners go in a 0..100 wide box, keeping the real
 * proportions: base on the bottom, the apex `apexOffset` from the left end
 * (it may lie outside the base for an obtuse triangle).
 */
export function triangleLayout(base: number, height: number, apexOffset: number) {
  const left = Math.min(0, apexOffset);
  const right = Math.max(base, apexOffset);
  const width = right - left;
  const scale = Math.min(240 / width, 150 / height);
  const x0 = 30 + (240 - width * scale) / 2;
  const y0 = 20 + 150; // the base line
  const bx = (v: number) => x0 + (v - left) * scale;
  return {
    scale,
    a: { x: bx(0), y: y0 },
    b: { x: bx(base), y: y0 },
    apex: { x: bx(apexOffset), y: y0 - height * scale },
    foot: { x: bx(apexOffset), y: y0 },
  };
}

/** Rough width of a label in drawing units (digits and Latin/Cyrillic letters at most ~0.62 em). */
export const textWidth = (text: string, size: number) => text.length * size * 0.62;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where the triangle's labels go and the viewBox that holds the drawing and
 * every label with 6 units to spare (F-45). The base label sits under the
 * base; the height label beside the altitude, on the side away from the
 * triangle's body, and on the left when the right side has no room.
 */
export function triangleLabels(
  l: ReturnType<typeof triangleLayout>,
  baseText: string | null,
  heightText: string | null,
  size = 12,
): {
  base?: { x: number; y: number };
  height?: { x: number; y: number; anchor: 'start' | 'end' };
  viewBox: Box;
} {
  const pad = 6;
  const xs = [l.a.x, l.b.x, l.apex.x, l.foot.x];
  const ys = [l.a.y, l.apex.y];
  const out: ReturnType<typeof triangleLabels> = { viewBox: { x: 0, y: 0, width: 0, height: 0 } };
  if (baseText) {
    const x = (l.a.x + l.b.x) / 2;
    const y = l.a.y + 16;
    out.base = { x, y };
    const w = textWidth(baseText, size);
    xs.push(x - w / 2, x + w / 2);
    ys.push(y);
  }
  if (heightText) {
    const w = textWidth(heightText, size);
    const y = (l.apex.y + l.foot.y) / 2 + size / 3;
    // right of the altitude unless the triangle's body lies there and the left is clear
    const bodyRight = (l.a.x + l.b.x) / 2 > l.foot.x;
    const anchor: 'start' | 'end' = bodyRight && l.foot.x - 4 - w >= 0 ? 'end' : 'start';
    const x = anchor === 'start' ? l.foot.x + 4 : l.foot.x - 4;
    out.height = { x, y, anchor };
    xs.push(anchor === 'start' ? x + w : x - w);
    ys.push(y - size, y);
  }
  const minX = Math.min(0, ...xs) - (Math.min(...xs) < pad ? pad : 0);
  const maxX = Math.max(300, ...xs.map((v) => v + pad));
  const minY = Math.min(0, ...ys.map((v) => v - pad));
  const maxY = Math.max(200, ...ys.map((v) => v + pad));
  out.viewBox = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  return out;
}

/** Digits of a whole number with the place each one stands in (0 = ones). */
export function placeDigits(n: number): { digit: number; place: number }[] {
  const digits = String(Math.trunc(n)).split('');
  return digits.map((d, i) => ({ digit: Number(d), place: digits.length - 1 - i }));
}

/** "3000 + 400 + 5": the non-zero places, largest first. */
export function expandedForm(n: number): string {
  return expandedFromPlaces(placeDigits(n));
}

/** The expanded form from digits in their places. */
export function expandedFromPlaces(
  places: readonly { digit: number; place: number }[],
  locale: string = 'en',
): string {
  return places
    .filter((p) => p.digit !== 0)
    .map((p) => groupDigits(String(p.digit) + '0'.repeat(p.place), locale))
    .join(' + ');
}

/**
 * Cells of a decimal or percent grid. `parts` of 10 gives one row of 10;
 * 100 gives 10 x 10; 1000 also shows 100 cells, each worth 10 parts, so a
 * cell can be partly filled (0..1).
 */
export function gridCells(filled: number, parts: number): number[] {
  const cells = Math.min(parts, 100);
  const per = parts / cells;
  return Array.from({ length: cells }, (_, i) =>
    Math.max(0, Math.min(1, (filled - i * per) / per)),
  );
}

/** The expression as a learner reads it: × ÷ and a real minus sign. */
export function prettyExpression(expression: string): string {
  return expression.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−').replace(/\s+/g, ' ');
}

/** LaTeX of "a/b ∘ c/d" for the fraction exercise. */
export function fractionOperationTex(
  a: number,
  b: number,
  c: number,
  d: number,
  operation: string,
): string {
  const sign: Record<string, string> = {
    add: '+',
    subtract: '-',
    multiply: '\\times',
    divide: '\\div',
  };
  return `\\frac{${a}}{${b}} ${sign[operation] ?? '+'} \\frac{${c}}{${d}}`;
}

/** The mean of the values, as the level the bars would settle at. */
export function mean(values: readonly number[]): number {
  return values.reduce((s, v) => s + v, 0) / values.length;
}

/**
 * The grid point under a tap on the construction grid, from where the tap is
 * in the picture (0..1 across and down). The picture has one empty cell of
 * margin on each side, rows grow upwards, and points snap to half cells.
 */
export function gridPointAt(fx: number, fy: number, size: number): [number, number] {
  const cells = size + 2;
  const snap = (v: number) => Math.max(0, Math.min(size, Math.round(v * 2) / 2));
  return [snap(fx * cells - 1), snap(cells - 1 - fy * cells)];
}
