/**
 * Grading of the exercises whose answer is not one number: sorting into
 * groups, matching pairs and constructing a figure. Everything here runs on
 * the server from the stored config; the learner is only ever sent
 * `learnerView`, which has no key in it.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Point } from '../content/visual/geometry';
import { type ConstructionConfig, gradeConstructionPoints } from '../content/visual/construction';

/** Components graded from their own config (the config holds the key). */
export const KEYED = ['drag_drop', 'matching_pairs', 'geometry_constructor'] as const;
export type Keyed = (typeof KEYED)[number];
export const isKeyed = (c: string): c is Keyed => (KEYED as readonly string[]).includes(c);

const id = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(80);
const coord = z.number().min(-1000).max(1000);

/** What a learner may send. Unknown fields are refused. */
export const answerBody = z
  .object({
    value: z.string().max(60).optional(),
    unit: z.string().max(10).optional(),
    /** Which issued task this answer is for (generated exercises). */
    instanceId: z.uuid().optional(),
    placements: z.record(id, id).optional(),
    /** single_choice: one option id; multiple_choice: option ids; ordering: item ids in order. */
    choice: id.optional(),
    choices: z.array(id).max(8).optional(),
    order: z.array(id).max(8).optional(),
    pairs: z
      .array(z.tuple([z.number().int().min(0).max(9), z.number().int().min(0).max(9)]))
      .max(10)
      .optional(),
    points: z
      .array(z.tuple([coord, coord]))
      .min(3)
      .max(4)
      .optional(),
  })
  .strict();
export type AnswerBody = z.infer<typeof answerBody>;

type Text = Record<string, string>;
interface DragDrop {
  items: { id: string; text: Text }[];
  targets: { id: string; text: Text; itemIds: string[] }[];
}
interface Matching {
  pairs: { left: Text; right: Text }[];
}
interface Constructor {
  shape: 'triangle' | 'parallelogram' | 'rhombus' | 'trapezoid';
  points: Point[];
  tolerance: number;
}

/** A shuffle that is the same for one learner and exercise and never leaves the order unchanged. */
export function shuffled(n: number, seed: string): number[] {
  const bytes = createHash('sha256').update(seed).digest();
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i -= 1) {
    const j = bytes[i % bytes.length]! % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order.every((v, i) => v === i) && n > 1 ? [...order.slice(1), order[0]!] : order;
}

const pickText = (t: Text, locale: string, fallback: string): string =>
  t[locale] ?? t[fallback] ?? Object.values(t)[0] ?? '';

/** The config as a learner may see it: no placement key, no pairing, no reference figure. */
export function learnerView(
  component: Keyed,
  config: Record<string, unknown>,
  seed: string,
  locale: string,
  fallback: string,
): Record<string, unknown> {
  if (component === 'drag_drop') {
    const c = config as unknown as DragDrop;
    return {
      items: c.items.map((i) => ({ id: i.id, text: pickText(i.text, locale, fallback) })),
      targets: c.targets.map((t) => ({ id: t.id, text: pickText(t.text, locale, fallback) })),
    };
  }
  if (component === 'matching_pairs') {
    const c = config as unknown as Matching;
    const order = shuffled(c.pairs.length, seed);
    return {
      lefts: c.pairs.map((p) => pickText(p.left, locale, fallback)),
      rights: order.map((k) => pickText(c.pairs[k]!.right, locale, fallback)),
    };
  }
  const c = config as unknown as Constructor;
  const reach = Math.ceil(Math.max(...c.points.flat().map(Math.abs)));
  return { shape: c.shape, pointCount: c.points.length, grid: Math.max(12, reach + 2) };
}

/** Every item in a target that lists it, and no item left out. */
export function gradeDragDrop(config: Record<string, unknown>, given: AnswerBody): boolean {
  const c = config as unknown as DragDrop;
  const placed = given.placements;
  if (!placed) return false;
  const known = new Set(c.targets.map((t) => t.id));
  if (Object.keys(placed).length !== c.items.length) return false;
  return c.items.every((item) => {
    const target = placed[item.id];
    if (target === undefined || !known.has(target)) return false;
    return c.targets.find((t) => t.id === target)!.itemIds.includes(item.id);
  });
}

/** Every left text matched with its own right text, each right used once. */
export function gradeMatching(
  config: Record<string, unknown>,
  seed: string,
  given: AnswerBody,
): boolean {
  const c = config as unknown as Matching;
  const n = c.pairs.length;
  const pairs = given.pairs;
  if (!pairs || pairs.length !== n) return false;
  const order = shuffled(n, seed);
  const lefts = new Set<number>();
  const rights = new Set<number>();
  for (const [left, shown] of pairs) {
    if (left >= n || shown >= n) return false;
    lefts.add(left);
    rights.add(shown);
    if (order[shown] !== left) return false;
  }
  return lefts.size === n && rights.size === n;
}

export function gradeConstruction(config: Record<string, unknown>, given: AnswerBody): boolean {
  const pts = given.points as Point[] | undefined;
  if (!pts) return false;
  return gradeConstructionPoints(config as unknown as ConstructionConfig, pts);
}
