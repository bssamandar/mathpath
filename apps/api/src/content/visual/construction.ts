/**
 * Grading of a figure the learner builds on the grid (geometry_constructor).
 *
 * Two modes, chosen by the author with `match`:
 *
 * - `congruent` (the default): copy the reference figure. The learner's
 *   points must be the reference moved as a whole: shifted, and also turned
 *   (`allowRotation`, default true) and mirrored (`allowReflection`, default
 *   true). Every pairwise distance between corners must agree, so two figures
 *   with the same area but other sides (F-44) are different.
 * - `conditions`: build a figure from stated measurements. Only what
 *   `conditions` names is checked (base, height, where the altitude falls,
 *   the other side, the top base), on top of the shape's own properties
 *   (parallel sides, equal sides). The reference figure is one valid answer
 *   and must pass its own conditions (checked on import).
 *
 * In both modes the corners may be clicked in any order around the figure
 * (the starting corner and the direction do not matter), and a figure with
 * coinciding points, three corners in a line, zero area or crossing sides is
 * refused. `tolerance` is in grid units and applies to every length compared
 * (side, distance, base, height, offset); it is also the distance under which
 * two points count as one.
 *
 * Everything here runs on the server from the stored config; the learner is
 * sent only the shape, the number of corners and the grid size.
 */
import { cross, dist, type Point, parallel, polygonProblems } from './geometry';

export type ConstructorShape = 'triangle' | 'parallelogram' | 'rhombus' | 'trapezoid';

export interface ConstructionConditions {
  /** Length of the side the figure stands on. */
  base?: number;
  /** Distance from the base line to the opposite corner (triangle) or side (quadrilateral). */
  height?: number;
  /**
   * Triangle: where the altitude meets the base line, measured along the base
   * from its first corner (0 = at that corner, `base` = at the other end,
   * negative or above `base` = outside the base). With reflection allowed,
   * measuring from either end counts.
   */
  apexOffset?: number;
  /** Triangle: the altitude falls inside the base, outside it, or on a corner. */
  footPosition?: 'inside' | 'outside' | 'vertex';
  /** Parallelogram: length of the side next to the base. */
  side?: number;
  /** Trapezoid: length of the other parallel side. */
  topBase?: number;
}

export interface ConstructionConfig {
  shape: ConstructorShape;
  points: Point[];
  tolerance: number;
  match?: 'congruent' | 'conditions';
  allowRotation?: boolean;
  allowReflection?: boolean;
  conditions?: ConstructionConditions;
}

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

/** Every way to walk round the corners: any starting corner, either direction. */
export function cyclicOrders(n: number): number[][] {
  const out: number[][] = [];
  for (let start = 0; start < n; start++) {
    out.push(Array.from({ length: n }, (_, i) => (start + i) % n));
    out.push(Array.from({ length: n }, (_, i) => (start - i + n) % n));
  }
  return out;
}

/** The ways four clicked points can be joined into a quadrilateral (crossing ones are refused later). */
const QUAD_JOINS = [
  [0, 1, 2, 3],
  [0, 1, 3, 2],
  [0, 2, 1, 3],
];

/** The learner's points arranged as simple polygons that could be meant. */
function polygonsFrom(points: Point[], tol: number): Point[][] {
  const joins = points.length === 3 ? [[0, 1, 2]] : QUAD_JOINS;
  return joins
    .map((j) => j.map((i) => points[i]!))
    .filter((p) => polygonProblems(p, tol).length === 0);
}

/** The shape's own properties: parallel sides, equal sides. */
export function hasShape(shape: ConstructorShape, p: Point[], tol: number): boolean {
  if (polygonProblems(p, tol).length > 0) return false;
  if (shape === 'triangle') return p.length === 3;
  if (p.length !== 4) return false;
  const [a, b, c, d] = p as [Point, Point, Point, Point];
  const par1 = parallel(a, b, d, c, tol);
  const par2 = parallel(b, c, a, d, tol);
  if (shape === 'trapezoid') return par1 !== par2;
  if (!(par1 && par2)) return false;
  return shape !== 'rhombus' || near(dist(a, b), dist(b, c), tol);
}

/**
 * Is `q` the reference `p` moved as a whole, with the corners in this order?
 * Translation is always allowed; turning and mirroring as configured.
 */
function sameFigure(
  p: Point[],
  q: Point[],
  tol: number,
  allowRotation: boolean,
  allowReflection: boolean,
): boolean {
  const n = p.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (!near(dist(p[i]!, p[j]!), dist(q[i]!, q[j]!), tol)) return false;
  // Same distances: q is p moved by an isometry. Which kind?
  const u = sub(p[1]!, p[0]!);
  const v = sub(p[2]!, p[0]!);
  const u2 = sub(q[1]!, q[0]!);
  const v2 = sub(q[2]!, q[0]!);
  const mirrored = Math.sign(cross(u, v)) !== Math.sign(cross(u2, v2));
  if (mirrored && !allowReflection) return false;
  if (allowRotation) return true;
  // No turning: every side keeps its direction, or is mirrored in the
  // vertical or the horizontal axis (a flip that is not also a turn).
  const flips: ((a: Point) => Point)[] = mirrored
    ? [([x, y]) => [-x, y], ([x, y]) => [x, -y]]
    : [(a) => a];
  return flips.some((f) =>
    p.every((_, i) => {
      const e = f(sub(p[(i + 1) % n]!, p[i]!));
      const g = sub(q[(i + 1) % n]!, q[i]!);
      return near(e[0], g[0], tol) && near(e[1], g[1], tol);
    }),
  );
}

/** Distance from point `x` to the line through `a` and `b`. */
function lineDistance(a: Point, b: Point, x: Point): number {
  return Math.abs(cross(sub(b, a), sub(x, a))) / dist(a, b);
}

/** Position of the foot of the perpendicular from `x`, along `a`→`b`, as a length from `a`. */
function footAlong(a: Point, b: Point, x: Point): number {
  const d = sub(b, a);
  const w = sub(x, a);
  return (d[0] * w[0] + d[1] * w[1]) / dist(a, b);
}

/**
 * Does the figure, standing on the side from corner 0 to corner 1, meet the
 * stated conditions? `q` is a valid figure of the right shape, already in
 * one walking order.
 */
function meetsConditions(
  shape: ConstructorShape,
  q: Point[],
  k: ConstructionConditions,
  tol: number,
  allowRotation: boolean,
  allowReflection: boolean,
): boolean {
  const [a, b] = [q[0]!, q[1]!];
  if (!allowRotation && !near(a[1], b[1], tol)) return false; // the base must lie flat
  const base = dist(a, b);
  if (k.base !== undefined && !near(base, k.base, tol)) return false;
  if (shape === 'triangle') {
    const apex = q[2]!;
    // Without mirroring, the triangle is read counter-clockwise from its base.
    if (!allowReflection && cross(sub(b, a), sub(apex, a)) <= 0) return false;
    if (k.height !== undefined && !near(lineDistance(a, b, apex), k.height, tol)) return false;
    const foot = footAlong(a, b, apex);
    if (k.apexOffset !== undefined && !near(foot, k.apexOffset, tol)) return false;
    if (k.footPosition) {
      const atCorner = near(foot, 0, tol) || near(foot, base, tol);
      const inside = !atCorner && foot > 0 && foot < base;
      const where = atCorner ? 'vertex' : inside ? 'inside' : 'outside';
      if (where !== k.footPosition) return false;
    }
    return true;
  }
  const [c, d] = [q[2]!, q[3]!];
  // The base of a quadrilateral is a side with a parallel opposite side.
  if (!parallel(a, b, d, c, tol)) return false;
  if (!allowReflection && cross(sub(b, a), sub(d, a)) <= 0) return false;
  if (k.height !== undefined && !near(lineDistance(a, b, d), k.height, tol)) return false;
  if (k.side !== undefined && !near(dist(a, d), k.side, tol)) return false;
  if (k.topBase !== undefined && !near(dist(d, c), k.topBase, tol)) return false;
  return true;
}

/** True when the learner's points are an acceptable answer for this config. */
export function gradeConstructionPoints(config: ConstructionConfig, given: Point[]): boolean {
  const c = config;
  const n = c.shape === 'triangle' ? 3 : 4;
  if (given.length !== n || c.points.length !== n) return false;
  if (!given.every((p) => p.length === 2 && p.every(Number.isFinite))) return false;
  const tol = c.tolerance;
  const allowRotation = c.allowRotation ?? true;
  const allowReflection = c.allowReflection ?? true;
  const match = c.match ?? 'congruent';
  for (const polygon of polygonsFrom(given, tol)) {
    if (!hasShape(c.shape, polygon, tol)) continue;
    for (const order of cyclicOrders(n)) {
      const q = order.map((i) => polygon[i]!);
      if (match === 'congruent') {
        if (sameFigure(c.points, q, tol, allowRotation, allowReflection)) return true;
      } else if (
        meetsConditions(c.shape, q, c.conditions ?? {}, tol, allowRotation, allowReflection)
      ) {
        return true;
      }
    }
  }
  return false;
}

/** Problems with an authored config's grading settings (import checks). */
export function constructionConfigProblems(
  c: ConstructionConfig,
): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  const k = c.conditions;
  const match = c.match ?? 'congruent';
  if (match === 'congruent' && k)
    out.push({ field: 'conditions', message: 'conditions apply only with match "conditions"' });
  if (match === 'conditions') {
    if (!k || Object.keys(k).length === 0)
      out.push({ field: 'conditions', message: 'match "conditions" needs at least one condition' });
    else {
      const triangleOnly = ['apexOffset', 'footPosition'] as const;
      for (const f of triangleOnly)
        if (k[f] !== undefined && c.shape !== 'triangle')
          out.push({ field: `conditions/${f}`, message: `${f} applies only to a triangle` });
      if (k.side !== undefined && c.shape !== 'parallelogram')
        out.push({ field: 'conditions/side', message: 'side applies only to a parallelogram' });
      if (k.topBase !== undefined && c.shape !== 'trapezoid')
        out.push({ field: 'conditions/topBase', message: 'topBase applies only to a trapezoid' });
    }
  }
  if (out.length === 0 && polygonProblems(c.points, c.tolerance).length === 0) {
    if (!gradeConstructionPoints(c, c.points))
      out.push({
        field: 'points',
        message:
          match === 'conditions'
            ? 'the reference figure does not meet its own conditions'
            : 'the reference figure is not the stated shape',
      });
  }
  return out;
}
