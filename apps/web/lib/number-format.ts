/**
 * How numbers are written to learners (F-04): one place for every stem, hint,
 * solution, option, drawing label and readout.
 *
 * - uz and ru: digits in groups of three separated by a no-break space, and a
 *   decimal comma: `5 938 263`, `22,5`. en: `5,938,263`, `22.5`.
 * - Grouping starts at five digits (10 000), as in Uzbek and Russian school
 *   books, so years and four-digit numbers (`2024`, `1000`) stay as written.
 * - In running text only whole numbers that stand alone are grouped. Digits
 *   that touch letters, `_`, `-`, `/`, `:`, `#`, `@`, `+` or another number
 *   part (ids, codes, versions like `1.2.3`, phone numbers, times) are left
 *   alone, and so are links and `code` in backticks.
 *
 * The server reads the same forms back (packages/questions `readNumber`):
 * `500 000` with a space, a no-break space or a narrow no-break space.
 */

export type NumberLocale = 'uz-Latn' | 'ru' | 'en' | string;

/** The no-break space used between digit groups (never breaks a number across lines). */
export const GROUP = ' ';

const groupSep = (locale: NumberLocale) => (locale === 'en' ? ',' : GROUP);
const decimalSep = (locale: NumberLocale) => (locale === 'en' ? '.' : ',');

/** `5938263` → `5 938 263` (uz/ru) or `5,938,263` (en); fewer than five digits stay as they are. */
export function groupDigits(digits: string, locale: NumberLocale = 'uz-Latn'): string {
  if (digits.length < 5) return digits;
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, groupSep(locale));
}

/** A number for a learner: at most three decimals, grouped thousands, the locale's decimal mark. */
export function formatNumber(value: number, locale: NumberLocale = 'en'): string {
  if (!Number.isFinite(value)) return String(value);
  const text = String(Number(value.toFixed(3)));
  if (/e/i.test(text)) return text;
  const negative = text.startsWith('-');
  const [whole, fraction] = (negative ? text.slice(1) : text).split('.');
  const out = groupDigits(whole!, locale) + (fraction ? decimalSep(locale) + fraction : '');
  return negative ? `-${out}` : out;
}

/** Links and code are never touched. */
const PROTECTED = /(`[^`]*`|\b(?:https?:\/\/|www\.)\S+)/g;
/** A whole number of five or more digits standing alone (its decimal part, if any, is kept as is). */
const STANDALONE = /(?<![\p{L}\p{N}_\-/:#@+.,\\])(\d{5,})(?![\p{L}\p{N}_\-/:#@])/gu;

/** Groups the stand-alone whole numbers in plain text. */
export function formatNumbersInText(text: string, locale: NumberLocale = 'uz-Latn'): string {
  return text
    .split(PROTECTED)
    .map((part, i) =>
      i % 2 === 1 ? part : part.replace(STANDALONE, (d) => groupDigits(d, locale)),
    )
    .join('');
}

/** The same inside a TeX formula: a thin space (`\,`) between groups, which KaTeX draws without a break. */
export function formatNumbersInTex(tex: string): string {
  return tex.replace(/(?<![\p{L}\p{N}_\\.,^])(?<![_^]\{)(\d{5,})(?![\p{L}\p{N}_])/gu, (d) =>
    d.replace(/\B(?=(\d{3})+(?!\d))/g, '\\,'),
  );
}
