import { describe, expect, it } from 'vitest';
import {
  arcPath,
  boxCubes,
  compositeShape,
  fit,
  iso,
  paintOrder,
  protractorTicks,
  quadPoints,
  rayEnd,
  viewCells,
} from './activity-geometry';

describe('activity geometry', () => {
  it('places rays at the given angle', () => {
    const o = { x: 10, y: 10 };
    expect(rayEnd(o, 0, 5)).toEqual({ x: 15, y: 10 });
    const up = rayEnd(o, 90, 5);
    expect(up.x).toBeCloseTo(10);
    expect(up.y).toBeCloseTo(5);
    expect(arcPath(o, 90, 5)).toContain('A 5 5 0 0 0');
  });
  it('has a tick every 2 degrees and a long one every 10', () => {
    const t = protractorTicks();
    expect(t).toHaveLength(91);
    expect(t.filter((x) => x.long)).toHaveLength(19);
    expect(t.find((x) => x.degrees === 90)).toMatchObject({ long: true, label: true });
  });
  it('builds the quadrilaterals', () => {
    expect(quadPoints('parallelogram', 6, 4, 2)).toEqual([
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 8, y: 4 },
      { x: 2, y: 4 },
    ]);
    expect(quadPoints('trapezoid', 8, 3, 1, 4)[2]).toEqual({ x: 5, y: 3 });
  });
  it('keeps proportions when fitting and puts the base at the bottom', () => {
    const f = fit(quadPoints('parallelogram', 6, 3, 1), 300, 200);
    const a = f.map({ x: 0, y: 0 });
    const b = f.map({ x: 6, y: 0 });
    const c = f.map({ x: 1, y: 3 });
    expect(b.x - a.x).toBeCloseTo(6 * f.scale);
    expect(a.y - c.y).toBeCloseTo(3 * f.scale);
    expect(a.y).toBeGreaterThan(c.y);
  });
  it('draws the triangle above or cut out of the rectangle', () => {
    expect(compositeShape(6, 4, 3, 'attached').outline[3]).toEqual({ x: 3, y: 7 });
    const cut = compositeShape(6, 4, 3, 'cutout');
    expect(cut.outline[3]).toEqual({ x: 3, y: 1 });
    expect(cut.cut).toHaveLength(3);
  });
  it('projects cubes isometrically and orders them back to front', () => {
    expect(iso(0, 0, 1, 10)).toEqual({ x: 0, y: -10 });
    expect(iso(1, 0, 0, 10).x).toBeGreaterThan(0);
    expect(
      paintOrder([
        [1, 1, 1],
        [0, 0, 0],
      ])[0],
    ).toEqual([0, 0, 0]);
  });
  it('shows each view as the set of distinct cells', () => {
    const cubes: [number, number, number][] = [
      [0, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    expect(viewCells(cubes, 'front').sort()).toEqual([
      [0, 0],
      [0, 1],
    ]);
    expect(viewCells(cubes, 'top')).toHaveLength(2);
    expect(viewCells(cubes, 'side')).toHaveLength(3);
    expect(boxCubes(2, 3, 4)).toHaveLength(24);
  });
});
