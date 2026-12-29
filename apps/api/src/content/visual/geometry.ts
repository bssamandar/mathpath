/**
 * Plane geometry checks for authored shapes. Coordinates come from JSON as
 * floats, so every comparison takes a tolerance in the shape's own units.
 */
export type Point = readonly [number, number];

export const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
export const cross = (a: Point, b: Point): number => a[0] * b[1] - a[1] * b[0];

/** Signed area of the polygon (shoelace), positive when counter-clockwise. */
export function area(points: readonly Point[]): number {
  let sum = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!;
    sum += cross(p, q);
  });
  return sum / 2;
}

/** True when the sides `a`-`b` and `c`-`d` share a point (touching counts). */
function segmentsMeet(a: Point, b: Point, c: Point, d: Point, tol: number): boolean {
  const orient = (p: Point, q: Point, r: Point) => cross(sub(q, p), sub(r, p));
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (
    ((o1 > tol && o2 < -tol) || (o1 < -tol && o2 > tol)) &&
    ((o3 > tol && o4 < -tol) || (o3 < -tol && o4 > tol))
  )
    return true;
  const within = (p: Point, q: Point, r: Point) =>
    Math.abs(orient(p, q, r)) <= tol &&
    r[0] >= Math.min(p[0], q[0]) - tol &&
    r[0] <= Math.max(p[0], q[0]) + tol &&
    r[1] >= Math.min(p[1], q[1]) - tol &&
    r[1] <= Math.max(p[1], q[1]) + tol;
  return within(a, b, c) || within(a, b, d) || within(c, d, a) || within(c, d, b);
}

/** Problems that make a polygon unusable, in plain words; empty when it is fine. */
export function polygonProblems(points: readonly Point[], tol: number): string[] {
  const problems: string[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (dist(points[i]!, points[j]!) <= tol) problems.push(`points ${i} and ${j} coincide`);
    }
  }
  if (problems.length) return problems;
  if (Math.abs(area(points)) <= tol * tol) return ['the points are collinear (zero area)'];
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const prev = points[(i + n - 1) % n]!;
    const next = points[(i + 1) % n]!;
    if (n > 3 && Math.abs(cross(sub(p, prev), sub(next, p))) <= tol * dist(prev, next))
      problems.push(`three consecutive points around ${i} are collinear`);
  }
  if (n === 4) {
    const [a, b, c, d] = points as [Point, Point, Point, Point];
    if (segmentsMeet(a, b, c, d, tol) || segmentsMeet(b, c, d, a, tol))
      problems.push('the sides cross each other');
  }
  return problems;
}

/** Are the sides `a`-`b` and `c`-`d` parallel within tolerance? */
export function parallel(a: Point, b: Point, c: Point, d: Point, tol: number): boolean {
  const u = sub(b, a);
  const v = sub(d, c);
  return Math.abs(cross(u, v)) <= tol * Math.max(Math.hypot(...u), Math.hypot(...v));
}
