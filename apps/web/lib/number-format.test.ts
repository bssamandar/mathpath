import { describe, expect, it } from 'vitest';
import { expandedFromPlaces } from './activities';
import {
  formatNumber,
  formatNumbersInTex,
  formatNumbersInText,
  GROUP,
  groupDigits,
} from './number-format';

const sp = (s: string) => s.replace(/(?<=\d) (?=\d)/g, GROUP);

describe('number formatting (F-04)', () => {
  it('groups thousands with a no-break space in uz and ru, a comma in en', () => {
    expect(formatNumber(5938263, 'uz-Latn')).toBe(sp('5 938 263'));
    expect(formatNumber(5938263, 'ru')).toBe(sp('5 938 263'));
    expect(formatNumber(5938263, 'en')).toBe('5,938,263');
    expect(formatNumber(500000, 'uz-Latn')).toBe(sp('500 000'));
    expect(formatNumber(12345.5, 'ru')).toBe(sp('12 345,5'));
    expect(formatNumber(-10000, 'uz-Latn')).toBe(sp('-10 000'));
  });
  it('leaves numbers under five digits and decimals as before', () => {
    expect(formatNumber(2024, 'uz-Latn')).toBe('2024');
    expect(formatNumber(22.5, 'uz-Latn')).toBe('22,5');
    expect(formatNumber(0.125, 'en')).toBe('0.125');
    expect(groupDigits('1000')).toBe('1000');
  });
  it('groups stand-alone numbers in text and leaves ids, codes, links and versions alone', () => {
    expect(formatNumbersInText('Son 5938263 ni yozing.', 'uz-Latn')).toBe(
      sp('Son 5 938 263 ni yozing.'),
    );
    expect(formatNumbersInText('12345,678 m', 'ru')).toBe(sp('12 345,678 m'));
    for (const keep of [
      'g5-numbers-to-ten-million-visual-full-002',
      'id: abc12345',
      'v1.20000.3',
      '+998901110044',
      'https://example.uz/topic/123456',
      'kod `x = 1234567`',
      'ref #123456',
      '0,123456',
      '2024-yil',
    ]) {
      expect(formatNumbersInText(keep, 'uz-Latn'), keep).toBe(keep);
    }
  });
  it('groups inside formulas with a thin space', () => {
    expect(formatNumbersInTex('5938263 + 1')).toBe('5\\,938\\,263 + 1');
    expect(formatNumbersInTex('\\frac{100000}{4}')).toBe('\\frac{100\\,000}{4}');
    expect(formatNumbersInTex('x_{12345}')).toBe('x_{12345}');
  });
  it('writes the expanded form with grouped terms', () => {
    const places = [
      { place: 6, digit: 7 },
      { place: 5, digit: 0 },
      { place: 3, digit: 4 },
      { place: 0, digit: 5 },
    ];
    expect(expandedFromPlaces(places, 'uz-Latn')).toBe(sp('7 000 000 + 4000 + 5'));
  });
});
