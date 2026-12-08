import { describe, expect, it } from 'vitest';
import {
  anglePair,
  axisTicks,
  fillFraction,
  niceMax,
  pickLabel,
  polygonCorners,
  scaleTo,
} from './activity-data';

describe('activity data helpers', () => {
  it('rounds an axis maximum up to 1, 2 or 5 times a power of ten', () => {
    expect(niceMax(21)).toBe(50);
    expect(niceMax(9)).toBe(10);
    expect(niceMax(100)).toBe(100);
    expect(niceMax(0)).toBe(1);
  });
  it('gives axis ticks that end at the top', () => {
    expect(axisTicks(50)).toEqual([0, 10, 20, 30, 40, 50]);
  });
  it('scales a value into pixels', () => {
    expect(scaleTo(5, 0, 10, 200)).toBe(100);
    expect(scaleTo(-5, -10, 10, 200)).toBe(50);
  });
  it('keeps a fill between empty and full', () => {
    expect(fillFraction(350, 500)).toBeCloseTo(0.7);
    expect(fillFraction(600, 500)).toBe(1);
  });
  it('places polygon corners on a circle', () => {
    const c = polygonCorners(4, 10, 0, 0);
    expect(c).toHaveLength(4);
    expect(c[0]!.y).toBeCloseTo(-10);
    for (const p of c) expect(Math.hypot(p.x, p.y)).toBeCloseTo(10);
  });
  it('knows which arcs belong to each angle pair', () => {
    expect(anglePair('supplementary', 65).unknown).toEqual([65, 180]);
    expect(anglePair('complementary', 35).right).toBe(true);
    expect(anglePair('vertical_opposite', 40).unknown).toEqual([180, 220]);
  });
  it('picks the label of the learner language, Uzbek for English', () => {
    expect(pickLabel({ 'uz-Latn': 'a', ru: 'б' }, 'ru')).toBe('б');
    expect(pickLabel({ 'uz-Latn': 'a', ru: 'б' }, 'en')).toBe('a');
  });
});
