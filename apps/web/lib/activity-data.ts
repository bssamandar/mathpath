/**
 * Pure helpers for the data and measurement drawings (charts, coordinate
 * plane, angle pairs, polygons, tables, liquids). Nothing here knows the answer
 * to an exercise: it only turns a config into positions.
 */
import { rayEnd, type Pt } from './activity-geometry';

/** The text of a two-language label for a locale (English falls back to Uzbek). */
export function pickLabel(text: Record<string, string>, locale: string): string {
  return (locale === 'ru' ? text.ru : text['uz-Latn']) ?? text['uz-Latn'] ?? '';
}

/** A round axis maximum at or above `max`: 1, 2, 5 times a power of ten. */
export function niceMax(max: number): number {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) if (m * p >= max) return m * p;
  return 10 * p;
}

/** Axis ticks from 0 to `top` (4 to 5 steps). */
export function axisTicks(top: number): number[] {
  const step = top / 5 >= 1 ? top / 5 : top / 4;
  const out: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/** Position of a value on an axis of `size` pixels that runs from `min` to `max`. */
export function scaleTo(value: number, min: number, max: number, size: number): number {
  return ((value - min) / (max - min)) * size;
}

/** How full a container is, from 0 to 1. */
export function fillFraction(filled: number, capacity: number): number {
  return Math.max(0, Math.min(1, filled / capacity));
}

/** The corners of a polygon with `sides` sides around (cx, cy), the first one at the top. */
export function polygonCorners(sides: number, r: number, cx: number, cy: number): Pt[] {
  return Array.from({ length: sides }, (_, i) => {
    const a = 90 - (360 * i) / sides;
    const p = rayEnd({ x: cx, y: cy }, a, r);
    return { x: p.x, y: p.y };
  });
}

/** The point a label sits at: a little further from the centre than the corner. */
export function outward(p: Pt, cx: number, cy: number, by: number): Pt {
  const dx = p.x - cx;
  const dy = p.y - cy;
  const len = Math.hypot(dx, dy) || 1;
  return { x: p.x + (dx / len) * by, y: p.y + (dy / len) * by };
}

/**
 * Two lines through one point that make the angle pair the config names.
 * Returns the rays (angles in degrees counter-clockwise from the right) and the
 * arcs to mark: the known angle and the one to find.
 */
export function anglePair(
  relation: string,
  angle: number,
): { rays: number[]; known: [number, number]; unknown: [number, number]; right: boolean } {
  switch (relation) {
    case 'complementary':
      return { rays: [0, angle, 90], known: [0, angle], unknown: [angle, 90], right: true };
    case 'supplementary':
      return { rays: [0, angle, 180], known: [0, angle], unknown: [angle, 180], right: false };
    case 'vertical_opposite':
      return {
        rays: [0, angle, 180, 180 + angle],
        known: [0, angle],
        unknown: [180, 180 + angle],
        right: false,
      };
    default:
      return {
        rays: [0, angle, 180, 180 + angle],
        known: [0, angle],
        unknown: [angle, 180],
        right: false,
      };
  }
}

export interface ValueLabel {
  x: number;
  y: number;
  size: number;
}

/**
 * Where to write each value above its bar or point (F-16/F-17): centred on
 * its slot, the font shrunk (9 down to 7) to fit the slot, and a label that
 * would still touch its left neighbour lifted above it, so no two overlap on
 * any screen (the drawing scales as one). `tops` are the y of each bar top;
 * `widthOf` estimates a text's width at size 1.
 */
export function valueLabelLayout(
  texts: string[],
  centres: number[],
  tops: number[],
  slot: number,
  widthOf: (text: string) => number = (s) => s.length * 0.6,
): ValueLabel[] {
  const widest = Math.max(...texts.map(widthOf));
  const size = Math.max(7, Math.min(9, (slot * 0.95) / widest));
  const out: ValueLabel[] = [];
  texts.forEach((text, i) => {
    let y = tops[i]! - 4;
    // lift until no earlier label is touched (each lift moves above the one in the way)
    for (let moved = true; moved; ) {
      moved = false;
      for (let k = 0; k < i; k += 1) {
        const prev = out[k]!;
        const apart = Math.abs(centres[i]! - prev.x);
        const reach = ((widthOf(text) + widthOf(texts[k]!)) * size) / 2 + 1;
        if (apart < reach && Math.abs(y - prev.y) < size + 1) {
          y = prev.y - size - 1;
          moved = true;
        }
      }
    }
    out.push({ x: centres[i]!, y, size });
  });
  return out;
}

/** The axis top when values are written above the bars: room for up to three lifted rows. */
export function labelledTop(max: number, rows = 1): number {
  return niceMax(max * (1 + 0.12 * rows));
}
