import { describe, expect, it } from 'vitest';
import { placeDigits, studentConfig } from './student-config';

describe('studentConfig (F-18)', () => {
  it('sends the digits of a place value answer in their places, never the number', () => {
    const out = studentConfig('place_value', 'answer', { number: 9010060, showExpanded: false });
    expect(out).not.toHaveProperty('number');
    expect(out.places).toEqual(placeDigits(9010060));
    expect((out.places as { digit: number }[]).map((p) => p.digit).join('')).toBe('9010060');
  });
  it('keeps zeros in the middle and the place of each digit', () => {
    expect(placeDigits(7004035)).toEqual([
      { place: 6, digit: 7 },
      { place: 5, digit: 0 },
      { place: 4, digit: 0 },
      { place: 3, digit: 4 },
      { place: 2, digit: 0 },
      { place: 1, digit: 3 },
      { place: 0, digit: 5 },
    ]);
  });
  it('sends a marker position, a ray and a level instead of the value asked for', () => {
    expect(
      studentConfig('number_line', 'answer', { min: 0, max: 20, ticks: 20, target: 15 }),
    ).toEqual({ min: 0, max: 20, ticks: 20, targetAt: 0.75 });
    const angle = studentConfig('protractor', 'answer', { angle: 60, showMeasure: true });
    expect(angle).not.toHaveProperty('angle');
    expect(angle).toMatchObject({ showMeasure: false, ray: [0.5, 0.866025] });
    expect(
      studentConfig('liquid_volume', 'answer', { capacity: 1000, filled: 250, ticks: 4 }),
    ).toEqual({ capacity: 1000, ticks: 4, level: 0.25 });
  });
  it('leaves explore exercises and other components as authored', () => {
    const config = { number: 5938263, showExpanded: true };
    expect(studentConfig('place_value', 'explore', config)).toBe(config);
    expect(studentConfig('data_chart', 'answer', { values: [1] })).toEqual({ values: [1] });
  });
});
