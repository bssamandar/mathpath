/**
 * Pure geometry for the learner drawings (angles, quadrilaterals, composite
 * shapes, cubes). Nothing here knows the answer to an exercise.
 */

export interface Pt {
  x: number;
  y: number;
}

/** The end of a ray from `origin` at `degrees` (counter-clockwise from the right), y pointing down. */
export function rayEnd(origin: Pt, degrees: number, length: number): Pt {
  const r = (degrees * Math.PI) / 180;
  return { x: origin.x + length * Math.cos(r), y: origin.y - length * Math.sin(r) };
}

/** SVG path of the arc of an angle at `origin`, from 0 to `degrees`. */
export function arcPath(origin: Pt, degrees: number, radius: number): string {
  const end = rayEnd(origin, degrees, radius);
  const start = rayEnd(origin, 0, radius);
  const large = degrees > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${large} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/** Protractor ticks every 10 degrees (labelled) and every 2 (small). */
export function protractorTicks(): { degrees: number; long: boolean; label: boolean }[] {
  const out = [];
  for (let d = 0; d <= 180; d += 2)
    out.push({ degrees: d, long: d % 10 === 0, label: d % 30 === 0 });
  return out;
}

/** Corners of a parallelogram, rhombus or trapezoid in drawing units, base on the bottom. */
export function quadPoints(
  shape: 'parallelogram' | 'rhombus' | 'trapezoid',
  base: number,
  height: number,
  offset: number,
  topBase?: number,
): Pt[] {
  const top = shape === 'trapezoid' ? (topBase ?? base) : base;
  return [
    { x: 0, y: 0 },
    { x: base, y: 0 },
    { x: offset + top, y: height },
    { x: offset, y: height },
  ];
}

/** Fits points into a box (with a margin), y flipped so the base is at the bottom. */
export function fit(points: readonly Pt[], width: number, height: number, margin = 24) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const scale = Math.min(
    (width - 2 * margin) / (maxX - minX || 1),
    (height - 2 * margin) / (maxY - minY || 1),
  );
  const ox = margin + (width - 2 * margin - (maxX - minX) * scale) / 2;
  const oy = height - margin - (height - 2 * margin - (maxY - minY) * scale) / 2;
  return {
    scale,
    map: (p: Pt): Pt => ({ x: ox + (p.x - minX) * scale, y: oy - (p.y - minY) * scale }),
  };
}

/** Corners of the shape of `composite_area`, in drawing units with the rectangle's bottom-left at 0,0. */
export function compositeShape(
  width: number,
  height: number,
  triangleHeight: number,
  layout: 'attached' | 'cutout',
): { outline: Pt[]; cut: Pt[] | null } {
  const apex = layout === 'attached' ? height + triangleHeight : height - triangleHeight;
  if (layout === 'attached') {
    return {
      outline: [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: width / 2, y: apex },
        { x: 0, y: height },
      ],
      cut: null,
    };
  }
  return {
    outline: [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: width / 2, y: apex },
      { x: 0, y: height },
    ],
    cut: [
      { x: 0, y: height },
      { x: width, y: height },
      { x: width / 2, y: apex },
    ],
  };
}

/** Isometric projection of a cube corner: x to the right and down, y to the left and down, z up. */
export function iso(x: number, y: number, z: number, size: number): Pt {
  const c = Math.cos(Math.PI / 6);
  return { x: (x - y) * c * size, y: (x + y) * 0.5 * size - z * size };
}

/** Cubes sorted so nearer and higher ones are drawn last. */
export function paintOrder(cubes: readonly (readonly [number, number, number])[]) {
  return [...cubes].sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]) || a[2] - b[2]);
}

/** The cells a straight-on view shows: front looks along y, side along x, top along z. */
export function viewCells(
  cubes: readonly (readonly [number, number, number])[],
  view: 'front' | 'top' | 'side',
): [number, number][] {
  const cells = new Set<string>();
  for (const [x, y, z] of cubes) {
    const cell = view === 'front' ? [x, z] : view === 'side' ? [y, z] : [x, y];
    cells.add(cell.join(','));
  }
  return [...cells].map((s) => s.split(',').map(Number) as [number, number]);
}

/** A box of length x width x height unit cubes, as coordinates. */
export function boxCubes(
  length: number,
  width: number,
  height: number,
): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let z = 0; z < height; z += 1)
    for (let y = 0; y < width; y += 1) for (let x = 0; x < length; x += 1) out.push([x, y, z]);
  return out;
}
