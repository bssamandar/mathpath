import { describe, expect, it } from 'vitest';
import {
  expandedForm,
  fractionOperationTex,
  gridCells,
  lineTicks,
  mean,
  placeDigits,
  prettyExpression,
  slicePath,
  triangleLayout,
  unitLabel,
} from './activities';

describe('activities', () => {
  it('shows squared and cubed units', () => {
    expect(unitLabel('cm2')).toBe('cm²');
    expect(unitLabel('m3')).toBe('m³');
    expect(unitLabel('degree')).toBe('°');
  });
  it('spaces number line ticks evenly', () => {
    const t = lineTicks(0, 1, 10);
    expect(t).toHaveLength(11);
    expect(t[3]).toEqual({ at: 0.3, value: 0.3 });
    expect(lineTicks(-5, 5, 2).map((x) => x.value)).toEqual([-5, 0, 5]);
  });
  it('draws one closed slice per part', () => {
    expect(slicePath(0, 4, 50, 60, 60)).toBe('M 60 60 L 60.00 10.00 A 50 50 0 0 1 110.00 60.00 Z');
    expect(slicePath(0, 2, 50, 60, 60)).toContain(' 0 0 1 ');
  });
  it('keeps the triangle proportions and puts the apex outside for an obtuse one', () => {
    const l = triangleLayout(8, 6, 3);
    expect((l.b.x - l.a.x) / (l.a.y - l.apex.y)).toBeCloseTo(8 / 6);
    const obtuse = triangleLayout(4, 3, 7);
    expect(obtuse.apex.x).toBeGreaterThan(obtuse.b.x);
    expect(obtuse.a.x).toBeGreaterThanOrEqual(30);
  });
  it('splits a number into places and writes its expanded form', () => {
    expect(placeDigits(3405)).toEqual([
      { digit: 3, place: 3 },
      { digit: 4, place: 2 },
      { digit: 0, place: 1 },
      { digit: 5, place: 0 },
    ]);
    expect(expandedForm(3405)).toBe('3000 + 400 + 5');
  });
  it('fills grids by cell, partly for thousandths', () => {
    expect(gridCells(35, 100).filter((c) => c === 1)).toHaveLength(35);
    expect(gridCells(3, 10)).toEqual([1, 1, 1, 0, 0, 0, 0, 0, 0, 0]);
    const g = gridCells(15, 1000);
    expect(g).toHaveLength(100);
    expect(g[0]).toBe(1);
    expect(g[1]).toBeCloseTo(0.5);
    expect(g[2]).toBe(0);
  });
  it('writes expressions for reading', () => {
    expect(prettyExpression('12 + 3*4 - 6/2')).toBe('12 + 3×4 − 6÷2');
    expect(fractionOperationTex(1, 4, 1, 2, 'divide')).toBe('\\frac{1}{4} \\div \\frac{1}{2}');
    expect(mean([2, 4, 9])).toBe(5);
  });
});
