import { describe, expect, it } from 'vitest';
import {
  labelledTop,
  valueLabelLayout,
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

describe('value labels on charts (F-16/F-17)', () => {
  const boxes = (texts: string[], labels: { x: number; y: number; size: number }[]) =>
    labels.map((l, i) => ({
      left: l.x - (texts[i]!.length * 0.6 * l.size) / 2,
      right: l.x + (texts[i]!.length * 0.6 * l.size) / 2,
      top: l.y - l.size,
      bottom: l.y,
    }));
  const overlaps = (a: ReturnType<typeof boxes>[number], b: ReturnType<typeof boxes>[number]) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  it('fits the samples 450/470/610 and 6 100/6 500/8 700 without overlap', () => {
    for (const texts of [
      ['450', '470', '610'],
      ['6\u00a0100', '6\u00a0500', '8\u00a0700'],
    ]) {
      const slot = 256 / 3;
      const labels = valueLabelLayout(
        texts,
        [0, 1, 2].map((i) => 34 + i * slot + slot / 2),
        [60, 58, 30],
        slot,
      );
      expect(labels.every((l) => l.size === 9)).toBe(true);
      const b = boxes(texts, labels);
      expect(overlaps(b[0]!, b[1]!) || overlaps(b[1]!, b[2]!)).toBe(false);
    }
  });

  it('shrinks and lifts labels of twelve similar bars so none touch', () => {
    const texts = Array.from({ length: 12 }, (_, i) => `10\u00a0000\u00a000${i % 10}`);
    const slot = 256 / 12;
    const labels = valueLabelLayout(
      texts,
      texts.map((_, i) => 34 + i * slot + slot / 2),
      texts.map(() => 40),
      slot,
    );
    expect(labels[0]!.size).toBe(7);
    const b = boxes(texts, labels);
    for (let i = 0; i < b.length; i += 1)
      for (let k = 0; k < i; k += 1) expect(overlaps(b[i]!, b[k]!), `${k}-${i}`).toBe(false);
  });

  it('leaves headroom above the tallest bar', () => {
    expect(labelledTop(610)).toBeGreaterThan(610 * 1.1);
    expect(labelledTop(8700)).toBe(10000);
  });
});
