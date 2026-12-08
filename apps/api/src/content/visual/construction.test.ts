import { describe, expect, it } from 'vitest';
import {
  type ConstructionConfig,
  constructionConfigProblems,
  cyclicOrders,
  gradeConstructionPoints as grade,
} from './construction';

type P = [number, number][];
const mirrorX = (p: P): P => p.map(([x, y]) => [-x, y]);
const shift = (p: P, dx: number, dy: number): P => p.map(([x, y]) => [x + dx, y + dy]);
const turn90 = (p: P): P => p.map(([x, y]) => [-y, x]);

/** Codex F-44: g5-triangle-base-height-visual-full-003. */
const obtuse: ConstructionConfig = {
  shape: 'triangle',
  points: [
    [0, 0],
    [4, 0],
    [6, 3],
  ],
  tolerance: 0.1,
};

describe('triangle, copy mode (default)', () => {
  it('accepts the reference [[0,0],[4,0],[6,3]] (F-44)', () => {
    expect(grade(obtuse, obtuse.points as P)).toBe(true);
  });
  it('refuses [[0,0],[4,0],[2,3]]: same area 6, but the altitude falls inside the base (F-44)', () => {
    expect(
      grade(obtuse, [
        [0, 0],
        [4, 0],
        [2, 3],
      ]),
    ).toBe(false);
  });
  it('accepts a shifted copy, a mirrored copy, a turned copy and any clicking order', () => {
    const ref = obtuse.points as P;
    expect(grade(obtuse, shift(ref, 3, 2))).toBe(true);
    expect(grade(obtuse, shift(mirrorX(ref), 8, 0))).toBe(true); // [[8,0],[4,0],[2,3]]
    expect(grade(obtuse, shift(turn90(ref), 5, 0))).toBe(true);
    expect(
      grade(obtuse, [
        [6, 3],
        [0, 0],
        [4, 0],
      ]),
    ).toBe(true);
  });
  it('refuses a wrong base, a wrong height and other equal-area triangles', () => {
    const wrong: P[] = [
      [
        [0, 0],
        [5, 0],
        [7, 3],
      ], // base 5
      [
        [0, 0],
        [4, 0],
        [6, 4],
      ], // height 4
      [
        [0, 0],
        [4, 0],
        [7, 3],
      ], // foot 3 beyond the end, not 2
      [
        [0, 0],
        [4, 0],
        [0, 3],
      ], // right triangle, area 6
      [
        [0, 0],
        [6, 0],
        [6, 2],
      ], // area 6, other sides
    ];
    for (const w of wrong) expect(grade(obtuse, w), JSON.stringify(w)).toBe(false);
  });
  it('refuses degenerate input: repeated points, a straight line, wrong count, non-numbers', () => {
    expect(
      grade(obtuse, [
        [0, 0],
        [0, 0],
        [6, 3],
      ]),
    ).toBe(false);
    expect(
      grade(obtuse, [
        [0, 0],
        [2, 0],
        [4, 0],
      ]),
    ).toBe(false);
    expect(
      grade(obtuse, [
        [0, 0],
        [4, 0],
      ]),
    ).toBe(false);
    expect(
      grade(obtuse, [
        [0, 0],
        [4, 0],
        [Number.NaN, 3],
      ]),
    ).toBe(false);
  });
  it('honours allowReflection: false and allowRotation: false', () => {
    const noMirror = { ...obtuse, allowReflection: false };
    expect(grade(noMirror, shift(obtuse.points as P, 2, 2))).toBe(true);
    expect(grade(noMirror, shift(mirrorX(obtuse.points as P), 8, 0))).toBe(false);
    const noTurn = { ...obtuse, allowRotation: false };
    expect(grade(noTurn, shift(obtuse.points as P, 1, 1))).toBe(true);
    expect(grade(noTurn, shift(turn90(obtuse.points as P), 5, 0))).toBe(false);
    expect(grade(noTurn, shift(mirrorX(obtuse.points as P), 8, 0))).toBe(true); // a flip, not a turn
  });
});

describe('triangle, conditions mode', () => {
  const outside: ConstructionConfig = {
    ...obtuse,
    match: 'conditions',
    conditions: { base: 4, height: 3, footPosition: 'outside' },
  };
  it('accepts any triangle with base 4, height 3 and the altitude outside the base', () => {
    expect(grade(outside, obtuse.points as P)).toBe(true);
    expect(
      grade(outside, [
        [0, 0],
        [4, 0],
        [7, 3],
      ]),
    ).toBe(true);
    expect(
      grade(outside, [
        [2, 2],
        [6, 2],
        [-1, 5],
      ]),
    ).toBe(true);
  });
  it('refuses the altitude inside or on a corner, and a wrong base or height', () => {
    for (const w of [
      [
        [0, 0],
        [4, 0],
        [2, 3],
      ],
      [
        [0, 0],
        [4, 0],
        [4, 3],
      ],
      [
        [0, 0],
        [5, 0],
        [7, 3],
      ],
      [
        [0, 0],
        [4, 0],
        [6, 2],
      ],
    ] as P[])
      expect(grade(outside, w), JSON.stringify(w)).toBe(false);
  });
  it('checks the foot position exactly with apexOffset, from either end when mirroring is allowed', () => {
    const exact = {
      ...obtuse,
      match: 'conditions' as const,
      conditions: { base: 4, height: 3, apexOffset: 6 },
    };
    expect(grade(exact, obtuse.points as P)).toBe(true);
    expect(
      grade(exact, [
        [0, 0],
        [4, 0],
        [-2, 3],
      ]),
    ).toBe(true); // mirror image
    expect(
      grade({ ...exact, allowReflection: false }, [
        [0, 0],
        [4, 0],
        [-2, 3],
      ]),
    ).toBe(false);
    expect(
      grade(exact, [
        [0, 0],
        [4, 0],
        [2, 3],
      ]),
    ).toBe(false); // wrong projection of the apex
  });
  it('allowRotation: false keeps the base flat', () => {
    const flat = { ...outside, allowRotation: false };
    expect(grade(flat, obtuse.points as P)).toBe(true);
    expect(grade(flat, shift(turn90(obtuse.points as P), 5, 0))).toBe(false);
  });
});

describe('quadrilaterals', () => {
  const parallelogram: ConstructionConfig = {
    shape: 'parallelogram',
    points: [
      [0, 0],
      [4, 0],
      [5, 3],
      [1, 3],
    ],
    tolerance: 0.1,
  };
  it('parallelogram copy: shifted and mirrored pass; a rectangle of equal area does not', () => {
    expect(grade(parallelogram, shift(parallelogram.points as P, 2, 1))).toBe(true);
    expect(grade(parallelogram, shift(mirrorX(parallelogram.points as P), 6, 0))).toBe(true);
    expect(
      grade(parallelogram, [
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
      ]),
    ).toBe(false);
    expect(
      grade(parallelogram, [
        [0, 0],
        [4, 0],
        [7, 3],
        [3, 3],
      ]),
    ).toBe(false); // same base and height, other slant
  });
  it('parallelogram from conditions: base 4 and height 3, any slant', () => {
    const k = {
      ...parallelogram,
      match: 'conditions' as const,
      conditions: { base: 4, height: 3 },
    };
    expect(
      grade(k, [
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
      ]),
    ).toBe(true);
    expect(
      grade(k, [
        [0, 0],
        [4, 0],
        [7, 3],
        [3, 3],
      ]),
    ).toBe(true);
    expect(
      grade(k, [
        [0, 0],
        [4, 0],
        [5, 4],
        [1, 4],
      ]),
    ).toBe(false); // height 4
    expect(
      grade(k, [
        [0, 0],
        [6, 0],
        [4, 3],
        [1, 3],
      ]),
    ).toBe(false); // a trapezoid
  });
  const rhombus: ConstructionConfig = {
    shape: 'rhombus',
    points: [
      [0, 0],
      [5, 0],
      [8, 4],
      [3, 4],
    ],
    tolerance: 0.1,
  };
  it('rhombus: a copy passes, a parallelogram with unequal sides does not', () => {
    expect(grade(rhombus, shift(rhombus.points as P, 1, 1))).toBe(true);
    expect(
      grade(rhombus, [
        [0, 0],
        [5, 0],
        [6, 4],
        [1, 4],
      ]),
    ).toBe(false);
    const k = { ...rhombus, match: 'conditions' as const, conditions: { base: 5, height: 4 } };
    expect(grade(k, rhombus.points as P)).toBe(true);
    expect(
      grade(k, [
        [0, 0],
        [5, 0],
        [6, 4],
        [1, 4],
      ]),
    ).toBe(false); // sides 5 and √17
  });
  const trapezoid: ConstructionConfig = {
    shape: 'trapezoid',
    points: [
      [0, 0],
      [6, 0],
      [4, 3],
      [1, 3],
    ],
    tolerance: 0.1,
  };
  it('trapezoid: copy and conditions (bases and height)', () => {
    expect(grade(trapezoid, shift(mirrorX(trapezoid.points as P), 6, 0))).toBe(true);
    expect(
      grade(trapezoid, [
        [0, 0],
        [6, 0],
        [4.5, 3],
        [1.5, 3],
      ]),
    ).toBe(false); // same bases and height, other legs
    const k = {
      ...trapezoid,
      match: 'conditions' as const,
      conditions: { base: 6, topBase: 3, height: 3 },
    };
    expect(
      grade(k, [
        [0, 0],
        [6, 0],
        [5, 3],
        [2, 3],
      ]),
    ).toBe(true);
    expect(
      grade(k, [
        [0, 0],
        [6, 0],
        [6, 3],
        [3, 3],
      ]),
    ).toBe(true); // a right trapezoid also meets the conditions
    expect(
      grade(k, [
        [0, 0],
        [6, 0],
        [5, 3],
        [1, 3],
      ]),
    ).toBe(false); // top base 4
    expect(
      grade(k, [
        [0, 0],
        [6, 0],
        [7, 3],
        [1, 3],
      ]),
    ).toBe(false); // parallelogram
  });
  it('refuses crossing sides and three corners in a line', () => {
    expect(
      grade(parallelogram, [
        [0, 0],
        [4, 0],
        [8, 0],
        [1, 3],
      ]),
    ).toBe(false);
  });
});

describe('import checks', () => {
  it('needs conditions for match "conditions" and refuses them otherwise', () => {
    expect(constructionConfigProblems({ ...obtuse, match: 'conditions' })[0]?.field).toBe(
      'conditions',
    );
    expect(constructionConfigProblems({ ...obtuse, conditions: { base: 4 } })[0]?.message).toMatch(
      /only with match/,
    );
  });
  it('refuses a reference that fails its own conditions or a condition for another shape', () => {
    expect(
      constructionConfigProblems({
        ...obtuse,
        match: 'conditions',
        conditions: { base: 4, height: 3, footPosition: 'inside' },
      })[0]?.field,
    ).toBe('points');
    expect(
      constructionConfigProblems({
        shape: 'parallelogram',
        points: [
          [0, 0],
          [4, 0],
          [5, 3],
          [1, 3],
        ],
        tolerance: 0.1,
        match: 'conditions',
        conditions: { base: 4, apexOffset: 1 },
      })[0]?.field,
    ).toBe('conditions/apexOffset');
  });
  it('lists every walking order', () => {
    expect(cyclicOrders(3)).toHaveLength(6);
    expect(cyclicOrders(4)).toHaveLength(8);
  });
});
