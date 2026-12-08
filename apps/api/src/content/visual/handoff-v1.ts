/**
 * Visual handoff format 1 (the `.visual.json` sidecar): the strict schema.
 *
 * The shape follows `mathpath-activity-schema.json` as agreed with the
 * content authors. Unknown fields are errors everywhere. What a schema
 * cannot say (a target inside the range, an answer that matches the graphic)
 * is checked in `semantics.ts`.
 */
import { z } from 'zod';

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slug = z.string().regex(SLUG, 'lowercase letters, digits and single hyphens');
const text = z.string().min(1).max(2000);
export const bilingual = z.strictObject({ 'uz-Latn': text, ru: text });
export type Bilingual = z.infer<typeof bilingual>;

/** JSON numbers in a config stay in a range the exact arithmetic handles. */
const LIMIT = 1_000_000;
const num = z.number().min(-LIMIT).max(LIMIT);
const positive = z.number().gt(0).max(LIMIT);
const unit = z.enum(['cm', 'm']);

const place_value = z.strictObject({
  number: z.number().int().min(1).max(10_000_000),
  showExpanded: z.boolean(),
});
const number_line = z.strictObject({
  min: num,
  max: num,
  ticks: z.number().int().min(1).max(100),
  target: num.optional(),
});
const fraction_model = z.strictObject({
  shape: z.enum(['circle', 'bar']),
  parts: z.number().int().min(2).max(100),
  target: z.tuple([z.number().int().min(0), z.number().int().min(1)]),
});
const fraction_operation = z.strictObject({
  a: z.number().int().min(1).max(LIMIT),
  b: z.number().int().min(1).max(LIMIT),
  c: z.number().int().min(1).max(LIMIT),
  d: z.number().int().min(1).max(LIMIT),
  operation: z.enum(['add', 'subtract', 'multiply', 'divide']),
});
const decimal_grid = z.strictObject({
  filled: z.number().int().min(0),
  parts: z.union([z.literal(10), z.literal(100), z.literal(1000)]),
});
const step_solver = z.strictObject({ expression: z.string().min(1).max(300) });
const drag_drop = z.strictObject({
  items: z
    .array(z.strictObject({ id: slug, text: bilingual }))
    .min(1)
    .max(20),
  targets: z
    .array(
      z.strictObject({
        id: slug,
        text: bilingual,
        itemIds: z.array(slug).min(1).max(20),
      }),
    )
    .min(1)
    .max(20),
});
const matching_pairs = z.strictObject({
  pairs: z
    .array(z.strictObject({ left: bilingual, right: bilingual }))
    .min(2)
    .max(10),
});
const triangle_area = z.strictObject({
  base: positive,
  height: positive,
  apexOffset: num,
  showGrid: z.boolean(),
  showAltitude: z.boolean(),
  unit,
});
const composite_area = z.strictObject({
  rectangleWidth: positive,
  rectangleHeight: positive,
  triangleHeight: positive,
  layout: z.enum(['attached', 'cutout']),
  unit,
});
const cube_volume = z.strictObject({
  length: z.number().int().min(1).max(10),
  width: z.number().int().min(1).max(10),
  height: z.number().int().min(1).max(10),
  unit,
});
const geometry_3d = z.strictObject({
  cubes: z
    .array(
      z.tuple([
        z.number().int().min(0).max(9),
        z.number().int().min(0).max(9),
        z.number().int().min(0).max(9),
      ]),
    )
    .min(1)
    .max(100),
  view: z.enum(['isometric', 'front', 'top', 'side']),
});
const ratio_bar = z.strictObject({
  parts: z.array(z.number().int().min(1).max(LIMIT)).min(2).max(3),
  unitValue: positive,
});
const percentage_grid = z.strictObject({ percent: z.number().int().min(0).max(100) });
const average_balance = z.strictObject({
  values: z.array(z.number().min(0).max(LIMIT)).min(2).max(12),
});
const angle_explorer = z.strictObject({
  angle: z.number().min(0).max(180),
  showMeasure: z.boolean(),
});
const protractor = z.strictObject({
  angle: z.number().min(1).max(179),
  showMeasure: z.boolean(),
});
const geometry_constructor = z.strictObject({
  shape: z.enum(['triangle', 'parallelogram', 'rhombus', 'trapezoid']),
  points: z
    .array(z.tuple([num, num]))
    .min(3)
    .max(4),
  tolerance: positive,
});
const quadrilateral_explorer = z.strictObject({
  shape: z.enum(['parallelogram', 'rhombus', 'trapezoid']),
  base: positive,
  height: positive,
  offset: num,
  topBase: positive.optional(),
});

export const CONFIGS = {
  place_value,
  number_line,
  fraction_model,
  fraction_operation,
  decimal_grid,
  step_solver,
  drag_drop,
  matching_pairs,
  triangle_area,
  composite_area,
  cube_volume,
  geometry_3d,
  ratio_bar,
  percentage_grid,
  average_balance,
  angle_explorer,
  protractor,
  geometry_constructor,
  quadrilateral_explorer,
} as const;
export type ComponentName = keyof typeof CONFIGS;
export const COMPONENTS = Object.keys(CONFIGS) as ComponentName[];

/** Components whose `answer` mode a numeric `expectedAnswer` can grade (handoff 1). */
export const NUMERIC_ANSWER = [
  'place_value',
  'number_line',
  'fraction_operation',
  'decimal_grid',
  'step_solver',
  'triangle_area',
  'composite_area',
  'cube_volume',
  'percentage_grid',
  'average_balance',
  'angle_explorer',
  'protractor',
] as const satisfies readonly ComponentName[];

const expectedAnswer = z.strictObject({
  value: num.or(z.number()),
  unit: z.string().max(20).optional(),
});

const common = {
  externalRef: slug,
  topicSlug: slug,
  placement: z.enum(['topic_activity', 'question_visual', 'video_visual']),
  questionRef: slug.optional(),
  sceneStartSecond: z.number().int().min(0).optional(),
  prompt: bilingual,
  mode: z.enum(['explore', 'answer', 'display']),
  expectedAnswer: expectedAnswer.optional(),
  notes: z.string().max(2000).optional(),
};

/** One asset as the importer sees it; `config` is checked per component by the schema. */
export interface VisualAsset {
  externalRef: string;
  topicSlug: string;
  component: ComponentName;
  placement: 'topic_activity' | 'question_visual' | 'video_visual';
  mode: 'explore' | 'answer' | 'display';
  questionRef?: string;
  sceneStartSecond?: number;
  prompt: Bilingual;
  config: Record<string, unknown>;
  expectedAnswer?: { value: number; unit?: string };
  notes?: string;
}

const variants = COMPONENTS.map((name) =>
  z.strictObject({ ...common, component: z.literal(name), config: CONFIGS[name] }),
) as unknown as [z.ZodObject, ...z.ZodObject[]];

/** One asset. The component decides the config shape. */
export const asset = z.discriminatedUnion('component', variants as never).superRefine((a, ctx) => {
  const v = a as unknown as VisualAsset;
  const fail = (path: string, message: string) =>
    ctx.addIssue({ code: 'custom', path: [path], message });
  if (v.placement === 'question_visual') {
    if (v.questionRef === undefined) fail('questionRef', 'a question visual names its question');
    if (v.mode !== 'display') fail('mode', 'a question visual only displays');
  } else if (v.questionRef !== undefined)
    fail('questionRef', 'only a question visual has questionRef');
  if (v.placement === 'video_visual') {
    if (v.sceneStartSecond === undefined)
      fail('sceneStartSecond', 'a video visual names its scene');
    if (v.mode !== 'display') fail('mode', 'a video visual only displays');
  } else if (v.sceneStartSecond !== undefined)
    fail('sceneStartSecond', 'only a video visual has sceneStartSecond');
  if (v.mode === 'answer') {
    if (v.expectedAnswer === undefined)
      fail('expectedAnswer', 'an answer exercise needs expectedAnswer');
    if (!(NUMERIC_ANSWER as readonly string[]).includes(v.component))
      fail('mode', `${v.component} cannot be graded by a number in handoff format 1`);
  } else if (v.expectedAnswer !== undefined) {
    fail('expectedAnswer', 'only answer mode has expectedAnswer');
  }
}) as unknown as z.ZodType<VisualAsset>;

export const handoffV1 = z.strictObject({
  handoffVersion: z.literal(1),
  trackSlug: slug,
  courseSlug: slug,
  chapterSlug: slug,
  assets: z.array(asset).min(1).max(500),
});
export type HandoffV1 = z.infer<typeof handoffV1>;
