import { describe, expect, it } from 'vitest';
import {
  answerBody,
  gradeConstruction,
  gradeDragDrop,
  gradeMatching,
  learnerView,
  shuffled,
} from './grading';

const bi = (a: string) => ({ 'uz-Latn': a, ru: `${a} ru` });
const drag = {
  items: [
    { id: 'two', text: bi('2') },
    { id: 'three', text: bi('3') },
    { id: 'four', text: bi('4') },
  ],
  targets: [
    { id: 'even', text: bi('juft'), itemIds: ['two', 'four'] },
    { id: 'odd', text: bi('toq'), itemIds: ['three'] },
  ],
};
const match = {
  pairs: [1, 2, 3, 4].map((n) => ({ left: bi(`l${n}`), right: bi(`r${n}`) })),
};
const parallelogram = {
  shape: 'parallelogram',
  points: [
    [0, 0],
    [4, 0],
    [5, 3],
    [1, 3],
  ],
  tolerance: 0.1,
};

describe('drag and drop', () => {
  it('needs every item in a target that lists it', () => {
    expect(gradeDragDrop(drag, { placements: { two: 'even', three: 'odd', four: 'even' } })).toBe(
      true,
    );
    expect(gradeDragDrop(drag, { placements: { two: 'even', three: 'even', four: 'even' } })).toBe(
      false,
    );
    expect(gradeDragDrop(drag, { placements: { two: 'even', three: 'odd' } })).toBe(false);
    expect(
      gradeDragDrop(drag, { placements: { two: 'even', three: 'odd', four: 'nowhere' } }),
    ).toBe(false);
    expect(gradeDragDrop(drag, {})).toBe(false);
  });
  it('sends no key to the learner', () => {
    const view = JSON.stringify(learnerView('drag_drop', drag, 's', 'uz-Latn', 'uz-Latn'));
    expect(view).not.toContain('itemIds');
    expect(view).toContain('juft');
  });
});

describe('matching', () => {
  const seed = 'user:rev';
  it('shuffles the right side the same way every time, never in order', () => {
    expect(shuffled(4, seed)).toEqual(shuffled(4, seed));
    for (let i = 0; i < 40; i += 1) expect(shuffled(4, `s${i}`)).not.toEqual([0, 1, 2, 3]);
    expect([...shuffled(10, seed)].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
  it('grades what the learner saw', () => {
    const view = learnerView('matching_pairs', match, seed, 'uz-Latn', 'uz-Latn') as {
      lefts: string[];
      rights: string[];
    };
    const right = (left: number) => view.rights.indexOf(`r${left + 1}`);
    const good = [0, 1, 2, 3].map((l) => [l, right(l)] as [number, number]);
    expect(gradeMatching(match, seed, { pairs: good })).toBe(true);
    expect(
      gradeMatching(match, seed, {
        pairs: [good[1]!, good[0]!, good[2]!, good[3]!].map(
          (p, i) => [i, p[1]] as [number, number],
        ),
      }),
    ).toBe(false);
    expect(gradeMatching(match, seed, { pairs: good.slice(1) })).toBe(false);
    expect(gradeMatching(match, seed, { pairs: [good[0]!, good[0]!, good[2]!, good[3]!] })).toBe(
      false,
    );
    expect(JSON.stringify(view)).not.toContain('"pairs"');
  });
});

describe('construction', () => {
  it('accepts a copy of the shape in any order and anywhere', () => {
    expect(
      gradeConstruction(parallelogram, {
        points: [
          [0, 0],
          [4, 0],
          [5, 3],
          [1, 3],
        ],
      }),
    ).toBe(true);
    expect(
      gradeConstruction(parallelogram, {
        points: [
          [1, 3],
          [0, 0],
          [5, 3],
          [4, 0],
        ],
      }),
    ).toBe(true);
    expect(
      gradeConstruction(parallelogram, {
        points: [
          [3, 2],
          [7, 2],
          [8, 5],
          [4, 5],
        ],
      }),
    ).toBe(true);
  });
  it('refuses another shape, another size or too few points', () => {
    const g = (points: [number, number][]) => gradeConstruction(parallelogram, { points });
    expect(
      g([
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
      ]),
    ).toBe(false); // a rectangle of the same area is not a copy (F-44: area alone is not enough)
    expect(
      g([
        [0, 0],
        [6, 0],
        [4, 3],
        [1, 3],
      ]),
    ).toBe(false); // a trapezoid
    expect(
      g([
        [0, 0],
        [8, 0],
        [9, 3],
        [1, 3],
      ]),
    ).toBe(false); // twice the area
    expect(
      g([
        [0, 0],
        [4, 0],
        [1, 3],
        [5, 3],
      ]),
    ).toBe(true); // clicked crosswise, still the same four points
    expect(
      g([
        [0, 0],
        [4, 0],
        [8, 0],
        [1, 3],
      ]),
    ).toBe(false); // three in a line
    expect(
      g([
        [0, 0],
        [4, 0],
        [5, 3],
      ]),
    ).toBe(false); // a point is missing
  });
  it('knows a trapezoid from a parallelogram and a rhombus from a parallelogram', () => {
    const trap = {
      shape: 'trapezoid',
      points: [
        [0, 0],
        [6, 0],
        [4, 3],
        [1, 3],
      ],
      tolerance: 0.1,
    };
    expect(
      gradeConstruction(trap, {
        points: [
          [0, 0],
          [6, 0],
          [4, 3],
          [1, 3],
        ],
      }),
    ).toBe(true);
    expect(
      gradeConstruction(trap, {
        points: [
          [0, 0],
          [6, 0],
          [7, 3],
          [1, 3],
        ],
      }),
    ).toBe(false); // parallelogram
    const rhombus = {
      shape: 'rhombus',
      points: [
        [0, 0],
        [5, 0],
        [8, 4],
        [3, 4],
      ],
      tolerance: 0.1,
    };
    expect(
      gradeConstruction(rhombus, {
        points: [
          [0, 0],
          [5, 0],
          [8, 4],
          [3, 4],
        ],
      }),
    ).toBe(true);
    expect(
      gradeConstruction(rhombus, {
        points: [
          [0, 0],
          [4, 0],
          [5, 4],
          [1, 4],
        ],
      }),
    ).toBe(false); // not equal sides
  });
  it('hides the reference figure from the learner', () => {
    const view = learnerView('geometry_constructor', parallelogram, 's', 'uz-Latn', 'uz-Latn');
    expect(view).toEqual({ shape: 'parallelogram', pointCount: 4, grid: 12 });
  });
});

describe('answer body', () => {
  it('refuses unknown fields and out of range numbers', () => {
    expect(answerBody.safeParse({ extra: 1 }).success).toBe(false);
    expect(
      answerBody.safeParse({
        points: [
          [0, 0],
          [1e9, 0],
          [0, 1],
        ],
      }).success,
    ).toBe(false);
    expect(answerBody.safeParse({ pairs: [[0, 99]] }).success).toBe(false);
  });
});
