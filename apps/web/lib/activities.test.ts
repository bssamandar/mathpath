import { describe, expect, it } from 'vitest';
import {
  checkShading,
  checkSolverStep,
  checkTick,
  localText,
  parseDragDrop,
  parseFraction,
  parseFractionModel,
  parseNumberLine,
  parseSolver,
  solverForExpression,
  tickValue,
  wrongPlacements,
} from './activities';

describe('fraction model', () => {
  it('reads the demo configs and rejects broken ones', () => {
    expect(parseFractionModel({ shape: 'circle', parts: 4, target: [1, 4] })).toEqual({
      shape: 'circle',
      parts: 4,
      target: [1, 4],
    });
    expect(parseFractionModel({})).toEqual({ shape: 'bar', parts: 4, target: null });
    expect(parseFractionModel({ parts: 1 })).toBeNull();
    expect(parseFractionModel({ shape: 'star' })).toBeNull();
    expect(parseFractionModel({ parts: 4, target: [5, 4] })).toBeNull();
    // 1/3 cannot be shaded with quarters.
    expect(parseFractionModel({ parts: 4, target: [1, 3] })).toBeNull();
    expect(parseFractionModel('nonsense')).toBeNull();
  });

  it('accepts equivalent shading and says which way a miss is', () => {
    const model = parseFractionModel({ parts: 8, target: [1, 2] })!;
    expect(checkShading(model, 4)).toBe('correct');
    expect(checkShading(model, 5)).toBe('too_many');
    expect(checkShading(model, 3)).toBe('too_few');
    expect(checkShading({ ...model, target: null }, 0)).toBe('correct');
  });
});

describe('number line', () => {
  it('finds the answer tick for a fraction or a number target', () => {
    expect(parseNumberLine({ min: 0, max: 1, ticks: 8, target: [3, 8] })?.answer).toBe(3);
    expect(parseNumberLine({ min: 0, max: 2, ticks: 8, target: [3, 4] })?.answer).toBe(3);
    expect(parseNumberLine({ min: 0, max: 1, ticks: 4, target: 0.75 })?.answer).toBe(3);
    // The demo config has no target: free exploration.
    expect(parseNumberLine({ min: 0, max: 1, ticks: 8 })?.answer).toBeNull();
    // 1/3 is not on a line of eighths.
    expect(parseNumberLine({ ticks: 8, target: [1, 3] })).toBeNull();
    expect(parseNumberLine({ min: 1, max: 1 })).toBeNull();
  });

  it('labels ticks as reduced fractions and points to the answer', () => {
    const line = parseNumberLine({ min: 0, max: 1, ticks: 8, target: [3, 8] })!;
    expect(tickValue(line, 4)).toEqual([1, 2]);
    expect(tickValue(line, 8)).toEqual([1, 1]);
    expect(checkTick(line, 3)).toBe('correct');
    expect(checkTick(line, 5)).toBe('left');
    expect(checkTick(line, 1)).toBe('right');
  });
});

describe('step solver', () => {
  it('builds denominator and numerator steps for like fractions', () => {
    const solver = solverForExpression('2/7 + 3/7')!;
    expect(solver.steps.map((s) => s.answer)).toEqual([
      [7, 1],
      [5, 1],
    ]);
    expect(solver.summary).toBe('2/7 + 3/7 = 5/7');
  });

  it('adds a common denominator and a simplify step when needed', () => {
    const solver = solverForExpression('1/4 + 1/12')!;
    expect(solver.steps.map((s) => s.answer)).toEqual([
      [12, 1],
      [4, 1],
      [1, 3],
    ]);
    expect(solver.summary).toBe('1/4 + 1/12 = 1/3');
    const simplify = solver.steps[2]!;
    expect(checkSolverStep(simplify, '1/3')).toBe(true);
    // The right value, but not in lowest terms.
    expect(checkSolverStep(simplify, '4/12')).toBe(false);
    expect(checkSolverStep(solver.steps[0]!, ' 12 ')).toBe(true);
    expect(checkSolverStep(solver.steps[0]!, 'abc')).toBe(false);
  });

  it('handles subtraction and authored steps', () => {
    expect(solverForExpression('5/6 - 1/6')!.summary).toBe('5/6 - 1/6 = 2/3');
    expect(solverForExpression('2x + 1')).toBeNull();
    const authored = parseSolver(
      { steps: [{ prompt: { 'uz-Latn': 'Yig‘indi?', ru: 'Сумма?' }, answer: '5/7' }] },
      'ru',
    )!;
    expect(authored.steps[0]!.prompt).toEqual({ text: 'Сумма?' });
    expect(parseSolver({ steps: [{ prompt: 'x', answer: 'oops' }] }, 'uz-Latn')).toBeNull();
  });
});

describe('drag and drop', () => {
  const config = {
    targets: ['< 1/2', { 'uz-Latn': '> 1/2', ru: '> 1/2 (ru)' }],
    items: [
      { label: '1/3', target: 0 },
      { label: '3/4', target: 1 },
    ],
  };

  it('reads labels in the reader’s language and checks placements', () => {
    const game = parseDragDrop(config, 'ru')!;
    expect(game.targets).toEqual(['< 1/2', '> 1/2 (ru)']);
    expect(wrongPlacements(game, [0, 1])).toEqual([]);
    expect(wrongPlacements(game, [1, null])).toEqual([0, 1]);
    expect(parseDragDrop({ ...config, items: [{ label: 'x', target: 5 }] }, 'uz-Latn')).toBeNull();
  });
});

describe('helpers', () => {
  it('parses fractions and picks localised text', () => {
    expect(parseFraction('-3 / 4')).toEqual([-3, 4]);
    expect(parseFraction('7')).toEqual([7, 1]);
    expect(parseFraction('1/0')).toBeNull();
    expect(localText({ ru: 'a' }, 'en')).toBe('a');
    expect(localText(42, 'en')).toBeNull();
  });
});
