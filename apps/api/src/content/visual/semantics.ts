/**
 * What a schema cannot say about a visual: ranges that depend on other
 * fields, shapes that must really be the shape they claim, and the expected
 * answer, which is recomputed here from the config with exact arithmetic
 * instead of being trusted.
 */
import { calc, ExpressionError, Rational } from '@mathpath/questions';
import type { z } from 'zod';
import { dist, parallel, type Point, polygonProblems } from './geometry';
import { type ConstructionConfig, constructionConfigProblems } from './construction';
import type { CONFIGS } from './handoff-v1';
import { type ComponentName, UNIT_TABLE, type VisualAsset } from './handoff-v1';

export interface Problem {
  /** JSON Pointer relative to the asset, for example `/config/target`. */
  path: string;
  code: string;
  message: string;
  severity: 'error' | 'warning';
}

const err = (path: string, code: string, message: string): Problem => ({
  path,
  code,
  message,
  severity: 'error',
});

const R = (n: number): Rational => {
  const r = Rational.parse(String(n));
  if (!r) throw new Error(`cannot read ${n} exactly`);
  return r;
};
const ri = (n: number): Rational => Rational.of(BigInt(n));

type Config<C extends ComponentName> = z.infer<(typeof CONFIGS)[C]>;

/** The answer a learner must give, and the unit that goes with it. */
interface Expected {
  value: Rational;
  unit?: string;
}

/** True when the fraction has a finite decimal form (only 2 and 5 in the denominator). */
function terminates(r: Rational): boolean {
  let d = r.den;
  for (const p of [2n, 5n]) while (d % p === 0n) d /= p;
  return d === 1n;
}

function squareUnit(unit: 'cm' | 'm', power: 2 | 3): string {
  return `${unit}${power}`;
}

/** Computes what the exercise asks for; null when it cannot be recomputed. */
export function expectedFor(a: VisualAsset): Expected | null {
  switch (a.component) {
    case 'number_line': {
      const c = a.config as Config<'number_line'>;
      return c.target === undefined ? null : { value: R(c.target) };
    }
    case 'fraction_operation': {
      const { a: p, b: q, c: r, d: s, operation } = a.config as Config<'fraction_operation'>;
      const x = Rational.of(p, q);
      const y = Rational.of(r, s);
      const value =
        operation === 'add'
          ? x.add(y)
          : operation === 'subtract'
            ? x.sub(y)
            : operation === 'multiply'
              ? x.mul(y)
              : x.div(y);
      return { value };
    }
    case 'decimal_grid': {
      const c = a.config as Config<'decimal_grid'>;
      return { value: Rational.of(c.filled, c.parts) };
    }
    case 'step_solver': {
      const v = calc((a.config as Config<'step_solver'>).expression);
      return typeof v === 'boolean' ? null : { value: v };
    }
    case 'triangle_area': {
      const c = a.config as Config<'triangle_area'>;
      return { value: R(c.base).mul(R(c.height)).div(ri(2)), unit: squareUnit(c.unit, 2) };
    }
    case 'composite_area': {
      const c = a.config as Config<'composite_area'>;
      const rect = R(c.rectangleWidth).mul(R(c.rectangleHeight));
      const tri = R(c.rectangleWidth).mul(R(c.triangleHeight)).div(ri(2));
      return {
        value: c.layout === 'attached' ? rect.add(tri) : rect.sub(tri),
        unit: squareUnit(c.unit, 2),
      };
    }
    case 'cube_volume': {
      const c = a.config as Config<'cube_volume'>;
      return { value: ri(c.length * c.width * c.height), unit: squareUnit(c.unit, 3) };
    }
    case 'percentage_grid':
      return { value: ri((a.config as Config<'percentage_grid'>).percent) };
    case 'geometry_3d':
      return { value: ri((a.config as Config<'geometry_3d'>).cubes.length) };
    case 'average_balance': {
      const vs = (a.config as Config<'average_balance'>).values.map(R);
      return { value: vs.reduce((s, x) => s.add(x), ri(0)).div(ri(vs.length)) };
    }
    case 'angle_explorer':
    case 'protractor':
      return { value: R((a.config as Config<'angle_explorer'>).angle), unit: 'degree' };
    case 'place_value':
      return { value: ri((a.config as Config<'place_value'>).number) };
    case 'data_chart': {
      const c = a.config as Config<'data_chart'>;
      const vs = c.categories.map((x) => R(x.value));
      const k = c.ask?.category;
      const o = c.ask?.other;
      const pick = (i: number | undefined) => (i === undefined ? undefined : vs[i]);
      switch (c.ask?.type) {
        case 'value':
          return pick(k) ? { value: pick(k)! } : null;
        case 'total':
          return { value: vs.reduce((s, x) => s.add(x), ri(0)) };
        case 'max':
          return { value: vs.reduce((m, x) => (x.compare(m) > 0 ? x : m)) };
        case 'min':
          return { value: vs.reduce((m, x) => (x.compare(m) < 0 ? x : m)) };
        case 'range': {
          const hi = vs.reduce((m, x) => (x.compare(m) > 0 ? x : m));
          const lo = vs.reduce((m, x) => (x.compare(m) < 0 ? x : m));
          return { value: hi.sub(lo) };
        }
        case 'mean':
          return { value: vs.reduce((s, x) => s.add(x), ri(0)).div(ri(vs.length)) };
        case 'difference':
          return pick(k) && pick(o) ? { value: pick(k)!.sub(pick(o)!) } : null;
        default:
          return null;
      }
    }
    case 'coordinate_plot': {
      const c = a.config as Config<'coordinate_plot'>;
      const p = c.ask ? c.points[c.ask.point] : undefined;
      const q = c.ask?.other === undefined ? undefined : c.points[c.ask.other];
      if (!c.ask || !p) return null;
      if (c.ask.type === 'x') return { value: R(p.x) };
      if (c.ask.type === 'y') return { value: R(p.y) };
      if (!q) return null;
      const d = c.ask.type === 'distance_x' ? R(p.x).sub(R(q.x)) : R(p.y).sub(R(q.y));
      return { value: d.compare(ri(0)) < 0 ? d.neg() : d };
    }
    case 'angle_relationships': {
      const c = a.config as Config<'angle_relationships'>;
      const x = R(c.angle);
      const v =
        c.relation === 'complementary'
          ? ri(90).sub(x)
          : c.relation === 'supplementary' || c.relation === 'vertical_adjacent'
            ? ri(180).sub(x)
            : x;
      return { value: v, unit: 'degree' };
    }
    case 'polygon_angles': {
      const c = a.config as Config<'polygon_angles'>;
      const sum = ri((c.sides - 2) * 180);
      if (c.kind === 'sum') return { value: sum, unit: 'degree' };
      if (c.kind === 'regular') return { value: sum.div(ri(c.sides)), unit: 'degree' };
      if (!c.knownAngles) return null;
      return {
        value: sum.sub(c.knownAngles.reduce((s, x) => s.add(R(x)), ri(0))),
        unit: 'degree',
      };
    }
    case 'unit_conversion': {
      const c = a.config as Config<'unit_conversion'>;
      const table = UNIT_TABLE[c.quantity] as Record<string, number>;
      const f = table[c.from];
      const t = table[c.to];
      if (f === undefined || t === undefined) return null;
      return { value: R(c.value).mul(ri(f)).div(ri(t)), unit: c.to };
    }
    case 'rate_table': {
      const c = a.config as Config<'rate_table'>;
      const known = c.rows.find((r) => r.total !== null);
      const blank = c.rows.filter((r) => r.total === null);
      if (!known || blank.length !== 1) return null;
      return { value: R(blank[0]!.quantity).mul(R(known.total!)).div(R(known.quantity)) };
    }
    case 'liquid_volume': {
      const c = a.config as Config<'liquid_volume'>;
      return { value: R(c.filled), unit: c.unit };
    }
    default:
      return null;
  }
}

/** The semantic problems of one asset (the schema has already passed). */
export function semanticProblems(a: VisualAsset): Problem[] {
  const out: Problem[] = [];
  const add = (path: string, code: string, message: string) => out.push(err(path, code, message));

  switch (a.component) {
    case 'number_line': {
      const c = a.config as Config<'number_line'>;
      if (!(c.min < c.max)) add('/config/max', 'RANGE_INVALID', 'max must be greater than min');
      else if (c.target !== undefined) {
        if (c.target < c.min || c.target > c.max)
          add('/config/target', 'TARGET_OUT_OF_RANGE', 'target lies outside min..max');
        else {
          const step = R(c.max).sub(R(c.min)).div(ri(c.ticks));
          if (!R(c.target).sub(R(c.min)).div(step).isInteger())
            add(
              '/config/target',
              'TARGET_OFF_TICK',
              'target is not on a tick mark (ticks divide the line into equal intervals)',
            );
        }
      }
      break;
    }
    case 'fraction_model': {
      const c = a.config as Config<'fraction_model'>;
      if (c.target[1] !== c.parts)
        add('/config/target', 'DENOMINATOR_MISMATCH', 'target denominator must equal parts');
      if (c.target[0] > c.target[1])
        add(
          '/config/target',
          'NUMERATOR_TOO_BIG',
          'numerator is larger than parts (use fraction_operation for improper fractions)',
        );
      break;
    }
    case 'fraction_operation': {
      const c = a.config as Config<'fraction_operation'>;
      if (c.operation === 'subtract' && Rational.of(c.a, c.b).compare(Rational.of(c.c, c.d)) < 0)
        add('/config/operation', 'NEGATIVE_RESULT', 'the difference would be negative');
      break;
    }
    case 'decimal_grid': {
      const c = a.config as Config<'decimal_grid'>;
      if (c.filled > c.parts)
        add('/config/filled', 'FILLED_TOO_BIG', 'filled is larger than parts');
      break;
    }
    case 'step_solver': {
      try {
        const v = calc((a.config as Config<'step_solver'>).expression);
        if (typeof v === 'boolean')
          add('/config/expression', 'NOT_A_NUMBER', 'the expression is not a number');
      } catch (error) {
        add(
          '/config/expression',
          'EXPRESSION_INVALID',
          error instanceof ExpressionError || error instanceof Error
            ? error.message
            : 'invalid expression',
        );
      }
      break;
    }
    case 'drag_drop': {
      const c = a.config as Config<'drag_drop'>;
      const items = new Set<string>();
      c.items.forEach((it, i) => {
        if (items.has(it.id))
          add(`/config/items/${i}/id`, 'DUPLICATE_ID', `item id ${it.id} is used twice`);
        items.add(it.id);
      });
      const targets = new Set<string>();
      const owner = new Map<string, string>();
      c.targets.forEach((t, i) => {
        if (targets.has(t.id))
          add(`/config/targets/${i}/id`, 'DUPLICATE_ID', `target id ${t.id} is used twice`);
        targets.add(t.id);
        t.itemIds.forEach((id, j) => {
          if (!items.has(id))
            add(`/config/targets/${i}/itemIds/${j}`, 'UNKNOWN_ITEM', `no item with id ${id}`);
          else if (owner.has(id) && owner.get(id) !== t.id)
            add(
              `/config/targets/${i}/itemIds/${j}`,
              'ITEM_IN_TWO_TARGETS',
              `item ${id} belongs to two targets`,
            );
          else if (owner.get(id) === t.id)
            add(
              `/config/targets/${i}/itemIds/${j}`,
              'DUPLICATE_ID',
              `item ${id} is listed twice in one target`,
            );
          owner.set(id, t.id);
        });
      });
      for (const id of items)
        if (!owner.has(id))
          add('/config/items', 'ITEM_WITHOUT_TARGET', `item ${id} has no correct target`);
      break;
    }
    case 'matching_pairs': {
      const c = a.config as Config<'matching_pairs'>;
      for (const side of ['left', 'right'] as const) {
        for (const lang of ['uz-Latn', 'ru'] as const) {
          const seen = new Set<string>();
          c.pairs.forEach((p, i) => {
            const key = p[side][lang].trim().toLowerCase();
            if (seen.has(key))
              add(
                `/config/pairs/${i}/${side}/${lang}`,
                'AMBIGUOUS_MATCH',
                `two pairs have the same ${side} text`,
              );
            seen.add(key);
          });
        }
      }
      break;
    }
    case 'composite_area': {
      const c = a.config as Config<'composite_area'>;
      if (c.layout === 'cutout' && c.triangleHeight > c.rectangleHeight)
        add(
          '/config/triangleHeight',
          'CUTOUT_OUTSIDE',
          'the cut-out triangle is taller than the rectangle',
        );
      break;
    }
    case 'geometry_3d': {
      const c = a.config as Config<'geometry_3d'>;
      const seen = new Set<string>();
      c.cubes.forEach((cube, i) => {
        const key = cube.join(',');
        if (seen.has(key)) add(`/config/cubes/${i}`, 'DUPLICATE_CUBE', `cube ${key} appears twice`);
        seen.add(key);
      });
      if (a.mode === 'answer' && c.view !== 'isometric')
        add(
          '/config/view',
          'VIEW_NOT_COUNTABLE',
          'counting the cubes needs the isometric view; a front, top or side view hides cubes',
        );
      break;
    }
    case 'geometry_constructor': {
      const c = a.config as Config<'geometry_constructor'>;
      const need = c.shape === 'triangle' ? 3 : 4;
      if (c.points.length !== need)
        add('/config/points', 'POINT_COUNT', `${c.shape} needs ${need} points`);
      else
        shapeProblems(c.shape, c.points as unknown as Point[], c.tolerance).forEach((m) =>
          add('/config/points', 'SHAPE_INVALID', m),
        );
      if (c.points.length === need)
        constructionConfigProblems(c as unknown as ConstructionConfig).forEach((p) =>
          add(`/config/${p.field}`, 'CONSTRUCTION_INVALID', p.message),
        );
      break;
    }
    case 'quadrilateral_explorer': {
      const c = a.config as Config<'quadrilateral_explorer'>;
      if (c.shape === 'trapezoid') {
        if (c.topBase === undefined)
          add('/config/topBase', 'TOP_BASE_REQUIRED', 'a trapezoid needs topBase');
        else if (Math.abs(c.topBase - c.base) < 1e-9)
          add(
            '/config/topBase',
            'TRAPEZOID_IS_PARALLELOGRAM',
            'topBase equals base, which is a parallelogram',
          );
      } else {
        if (c.topBase !== undefined)
          add('/config/topBase', 'TOP_BASE_NOT_ALLOWED', `topBase only applies to a trapezoid`);
        if (
          c.shape === 'rhombus' &&
          Math.abs(c.offset ** 2 + c.height ** 2 - c.base ** 2) > 1e-9 * c.base ** 2
        )
          add(
            '/config/offset',
            'RHOMBUS_SIDES',
            'offset² + height² must equal base² for a rhombus',
          );
      }
      break;
    }
    case 'data_chart': {
      const c = a.config as Config<'data_chart'>;
      const n = c.categories.length;
      const at = (i: number | undefined, key: string) => {
        if (i === undefined) add(`/config/ask/${key}`, 'ASK_INCOMPLETE', `ask.${key} is needed`);
        else if (i >= n) add(`/config/ask/${key}`, 'ASK_OUT_OF_RANGE', `no category ${i}`);
      };
      if (a.mode === 'answer' && !c.ask)
        add('/config/ask', 'ASK_REQUIRED', 'an answer exercise says what it asks');
      if (a.mode !== 'answer' && c.ask)
        add('/config/ask', 'ASK_ONLY_ANSWER', 'ask only belongs to answer mode');
      if (c.ask?.type === 'value') at(c.ask.category, 'category');
      if (c.showValueLabels && c.chart === 'pictogram')
        add(
          '/config/showValueLabels',
          'VALUE_LABELS_CHART',
          'value labels are drawn on bar and line charts only',
        );
      if (
        c.showValueLabels &&
        a.mode === 'answer' &&
        (c.ask?.type === 'value' || c.ask?.type === 'max' || c.ask?.type === 'min')
      )
        add(
          '/config/showValueLabels',
          'ANSWER_SHOWN',
          `with value labels the chart writes the answer to "${c.ask.type}"`,
        );
      if (c.ask?.type === 'difference') {
        at(c.ask.category, 'category');
        at(c.ask.other, 'other');
      }
      if (c.chart === 'pictogram') {
        if (c.iconValue === undefined)
          add('/config/iconValue', 'ICON_VALUE_REQUIRED', 'a pictogram needs iconValue');
        else
          c.categories.forEach((x, i) => {
            const k = R(x.value).div(R(c.iconValue!));
            if (!k.isInteger() || k.toNumber() > 20)
              add(
                `/config/categories/${i}/value`,
                'ICON_COUNT',
                'a pictogram value is a whole number of icons (at most 20)',
              );
          });
      } else if (c.iconValue !== undefined)
        add('/config/iconValue', 'ICON_VALUE_NOT_ALLOWED', 'iconValue only applies to a pictogram');
      break;
    }
    case 'coordinate_plot': {
      const c = a.config as Config<'coordinate_plot'>;
      if (c.xMin >= c.xMax || c.yMin >= c.yMax)
        add('/config/xMax', 'RANGE_INVALID', 'the window needs min < max on both axes');
      c.points.forEach((p, i) => {
        if (p.x < c.xMin || p.x > c.xMax || p.y < c.yMin || p.y > c.yMax)
          add(`/config/points/${i}`, 'POINT_OUTSIDE', `point ${p.label} lies outside the window`);
      });
      const labels = new Set<string>();
      c.points.forEach((p, i) => {
        if (labels.has(p.label))
          add(`/config/points/${i}/label`, 'DUPLICATE_LABEL', `label ${p.label} is used twice`);
        labels.add(p.label);
      });
      if (c.connect && c.points.length < 3)
        add('/config/connect', 'CONNECT_NEEDS_3', 'a polygon needs at least 3 points');
      if (a.mode === 'answer' && !c.ask)
        add('/config/ask', 'ASK_REQUIRED', 'an answer exercise says what it asks');
      if (a.mode !== 'answer' && c.ask)
        add('/config/ask', 'ASK_ONLY_ANSWER', 'ask only belongs to answer mode');
      if (c.ask) {
        if (c.ask.point >= c.points.length)
          add('/config/ask/point', 'ASK_OUT_OF_RANGE', `no point ${c.ask.point}`);
        const two = c.ask.type === 'distance_x' || c.ask.type === 'distance_y';
        if (two && (c.ask.other === undefined || c.ask.other >= c.points.length))
          add('/config/ask/other', 'ASK_INCOMPLETE', 'a distance needs a second point (ask.other)');
        if (!two && c.ask.other !== undefined)
          add('/config/ask/other', 'ASK_OTHER_NOT_ALLOWED', 'other only applies to a distance');
      }
      break;
    }
    case 'angle_relationships': {
      const c = a.config as Config<'angle_relationships'>;
      if (c.relation === 'complementary' && c.angle >= 90)
        add('/config/angle', 'ANGLE_TOO_BIG', 'a complementary pair needs an angle below 90');
      break;
    }
    case 'polygon_angles': {
      const c = a.config as Config<'polygon_angles'>;
      if (c.kind === 'missing') {
        if (!c.knownAngles || c.knownAngles.length !== c.sides - 1)
          add('/config/knownAngles', 'KNOWN_ANGLES_COUNT', `give ${c.sides - 1} known angles`);
        else {
          const rest = (c.sides - 2) * 180 - c.knownAngles.reduce((s, x) => s + x, 0);
          if (!(rest > 0 && rest < 180))
            add(
              '/config/knownAngles',
              'MISSING_ANGLE_INVALID',
              `the missing angle would be ${rest}: it must be between 0 and 180`,
            );
        }
      } else if (c.knownAngles !== undefined)
        add(
          '/config/knownAngles',
          'KNOWN_ANGLES_NOT_ALLOWED',
          'knownAngles only applies to kind "missing"',
        );
      break;
    }
    case 'unit_conversion': {
      const c = a.config as Config<'unit_conversion'>;
      const table = UNIT_TABLE[c.quantity] as Record<string, number>;
      for (const key of ['from', 'to'] as const)
        if (table[c[key]] === undefined)
          add(
            `/config/${key}`,
            'UNIT_UNKNOWN',
            `${c[key]} is not a ${c.quantity} unit (${Object.keys(table).join(', ')})`,
          );
      if (c.from === c.to) add('/config/to', 'SAME_UNIT', 'from and to are the same unit');
      break;
    }
    case 'rate_table': {
      const c = a.config as Config<'rate_table'>;
      const known = c.rows.filter((r) => r.total !== null);
      const blank = c.rows.filter((r) => r.total === null);
      if (a.mode === 'answer' && blank.length !== 1)
        add('/config/rows', 'ONE_BLANK', 'an answer exercise leaves exactly one total empty');
      if (a.mode !== 'answer' && blank.length > 0)
        add('/config/rows', 'BLANK_ONLY_ANSWER', 'only an answer exercise has an empty total');
      if (known.length === 0)
        add('/config/rows', 'NO_KNOWN_ROW', 'at least one row needs its total');
      else {
        const rate = R(known[0]!.total!).div(R(known[0]!.quantity));
        c.rows.forEach((r, i) => {
          if (r.total !== null && !R(r.total).div(R(r.quantity)).equals(rate))
            add(
              `/config/rows/${i}/total`,
              'NOT_PROPORTIONAL',
              'the rows must have the same rate (total / quantity)',
            );
        });
      }
      break;
    }
    case 'liquid_volume': {
      const c = a.config as Config<'liquid_volume'>;
      if (c.filled > c.capacity)
        add('/config/filled', 'OVERFILLED', 'filled is more than capacity');
      else if (
        !R(c.filled)
          .div(R(c.capacity).div(ri(c.ticks)))
          .isInteger()
      )
        add(
          '/config/filled',
          'LEVEL_OFF_TICK',
          'the level must sit on a tick mark (capacity / ticks)',
        );
      break;
    }
    default:
      break;
  }

  if (a.mode === 'answer') out.push(...answerProblems(a));
  return out;
}

function shapeProblems(shape: string, p: Point[], tol: number): string[] {
  const base = polygonProblems(p, tol);
  if (base.length) return base;
  if (shape === 'triangle') return [];
  const [a, b, c, d] = p as [Point, Point, Point, Point];
  const par1 = parallel(a, b, d, c, tol);
  const par2 = parallel(b, c, a, d, tol);
  if (shape === 'trapezoid')
    return par1 !== par2
      ? []
      : [
          par1
            ? 'both pairs of sides are parallel: that is a parallelogram'
            : 'no pair of sides is parallel',
        ];
  if (!(par1 && par2)) return ['the opposite sides are not parallel'];
  if (shape === 'rhombus' && Math.abs(dist(a, b) - dist(b, c)) > tol)
    return ['the sides of a rhombus must be equal'];
  return [];
}

function answerProblems(a: VisualAsset): Problem[] {
  const given = (a as { expectedAnswer?: { value: number; unit?: string } }).expectedAnswer;
  if (!given) return [];
  let expected: Expected | null;
  try {
    expected = expectedFor(a);
  } catch (error) {
    return [
      err(
        '/expectedAnswer',
        'ANSWER_NOT_COMPUTABLE',
        error instanceof Error ? error.message : 'cannot compute',
      ),
    ];
  }
  if (!expected) {
    return [
      {
        path: '/expectedAnswer',
        code: 'ANSWER_NOT_VERIFIED',
        message: `${a.component} has no independent check for its answer; review it by hand`,
        severity: 'warning',
      },
    ];
  }
  const out: Problem[] = [];
  const exact = Rational.parse(String(given.value));
  const matches = exact
    ? exact.equals(expected.value)
    : Math.abs(given.value - expected.value.toNumber()) < 1e-9;
  if (
    !matches &&
    !terminates(expected.value) &&
    Math.abs(given.value - expected.value.toNumber()) <= 5e-7
  ) {
    out.push({
      path: '/expectedAnswer/value',
      code: 'ANSWER_ROUNDED',
      message: `the exact answer is ${expected.value.toString()}; the rounded value ${given.value} is accepted only as a display value`,
      severity: 'warning',
    });
  } else if (!matches) {
    out.push(
      err(
        '/expectedAnswer/value',
        'ANSWER_MISMATCH',
        `the config gives ${expected.value.toString()}, expectedAnswer says ${given.value}`,
      ),
    );
  }
  if (expected.unit !== undefined && given.unit !== expected.unit) {
    out.push(
      err(
        '/expectedAnswer/unit',
        'UNIT_MISMATCH',
        `the unit must be "${expected.unit}", not "${given.unit ?? ''}"`,
      ),
    );
  }
  return out;
}
