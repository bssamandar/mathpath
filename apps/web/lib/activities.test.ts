import { describe, expect, it } from 'vitest';
import {
  expandedForm,
  formatNumber,
  gridPointAt,
  fractionOperationTex,
  gridCells,
  lineTicks,
  mean,
  placeDigits,
  prettyExpression,
  slicePath,
  textWidth,
  triangleLabels,
  triangleLayout,
  unitLabel,
} from './activities';

describe('activities', () => {
  it('shows squared and cubed units', () => {
    expect(unitLabel('cm2')).toBe('cm²');
    expect(unitLabel('m3')).toBe('m³');
    expect(unitLabel('degree')).toBe('°');
  });
  it('names units the way each language writes them', () => {
    expect(unitLabel('cm2', 'uz-Latn')).toBe('sm²');
    expect(unitLabel('cm2', 'ru')).toBe('см²');
    expect(unitLabel('ml', 'ru')).toBe('мл');
    expect(unitLabel('km', 'uz-Latn')).toBe('km');
    expect(unitLabel('degree', 'ru')).toBe('°');
    expect(unitLabel('cm3', 'en')).toBe('cm³');
  });
  it('finds the grid point under a tap, with y growing upwards', () => {
    // A 12-cell grid drawn with one cell of margin: 14 cells across.
    expect(gridPointAt(1 / 14, 13 / 14, 12)).toEqual([0, 0]);
    expect(gridPointAt(5 / 14, 10 / 14, 12)).toEqual([4, 3]);
    expect(gridPointAt(13 / 14, 1 / 14, 12)).toEqual([12, 12]);
    expect(gridPointAt(5.6 / 14, 9.2 / 14, 12)).toEqual([4.5, 4]);
    expect(gridPointAt(0, 1, 12)).toEqual([0, 0]);
  });
  it('writes decimals with a comma in Uzbek and Russian', () => {
    expect(formatNumber(2.5, 'uz-Latn')).toBe('2,5');
    expect(formatNumber(2.5, 'ru')).toBe('2,5');
    expect(formatNumber(2.5, 'en')).toBe('2.5');
    expect(formatNumber(0.1 + 0.2, 'ru')).toBe('0,3');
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
  it('keeps every triangle label inside the drawing at the slider extremes (F-45)', () => {
    for (const [b, h, d] of [
      [2, 2, -3],
      [2, 10, 15],
      [12, 10, 0],
      [2, 10, -15],
      [8, 1, 4],
    ] as const) {
      for (const unit of ['sm', 'см']) {
        const l = triangleLayout(b, h, d);
        const baseText = `${b} ${unit}`;
        const heightText = `${h} ${unit}`;
        const out = triangleLabels(l, baseText, heightText);
        const v = out.viewBox;
        const inside = (x1: number, x2: number, y1: number, y2: number) =>
          x1 >= v.x && x2 <= v.x + v.width && y1 >= v.y && y2 <= v.y + v.height;
        const hw = textWidth(heightText, 12);
        const hx = out.height!.anchor === 'start' ? out.height!.x : out.height!.x - hw;
        expect(
          inside(hx, hx + hw, out.height!.y - 12, out.height!.y),
          `h ${b},${h},${d} ${unit}`,
        ).toBe(true);
        const bw = textWidth(baseText, 12);
        expect(
          inside(out.base!.x - bw / 2, out.base!.x + bw / 2, out.base!.y - 12, out.base!.y),
          `b ${b},${h},${d}`,
        ).toBe(true);
        for (const p of [l.a, l.b, l.apex]) expect(inside(p.x, p.x, p.y, p.y)).toBe(true);
      }
    }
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
