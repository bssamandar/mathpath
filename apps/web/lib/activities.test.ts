import { describe, expect, it } from 'vitest';
import { lineTicks, slicePath, triangleLayout, unitLabel } from './activities';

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
});
