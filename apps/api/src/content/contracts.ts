/**
 * The contracts handed to the content AI (docs/contracts/), built from the code
 * that enforces them, so the files cannot drift from the importer:
 * JSON Schemas of the chapter file, the visual sidecar (format 1 and 2) and the
 * media index; the capabilities of every component; the grade 5 manifest
 * checked against the slug rules; and the 65-topic coverage matrix.
 *
 * A JSON Schema checks shape only. Meaning (answers recomputed from the
 * picture, 20 generated draws, links to topics and questions) is checked by
 * `import-content --check`; the schemas say so in their descriptions.
 */
import { z } from 'zod';
import { chapterFile } from './importer';
import { assetsIndex } from './media/assets-index';
import { BINDABLE, bindingList } from './visual/bindings';
import { exploreSchema, generatorSchema, KEYED_SPEC, responseSpecSchema } from './visual/generated';
import {
  COMPONENTS,
  type ComponentName,
  handoffV1,
  NUMERIC_ANSWER,
  V2_ONLY,
} from './visual/handoff-v1';

type Json = Record<string, unknown>;
const toSchema = (s: z.ZodType, title: string, description: string): Json => ({
  ...(z.toJSONSchema(s, { unrepresentable: 'any', io: 'input', target: 'draft-2020-12' }) as Json),
  title,
  description,
});

const MEANING =
  'Shape only. Run `node dist/cli/import-content.js --check` for the checks a schema cannot express.';

/** Format 1: the 19 original components; format 2 adds seven and the dynamic fields. */
function sidecarSchemas(): { v1: Json; v2: Json } {
  const base = toSchema(handoffV1, '', '') as {
    properties: { assets: { items: { oneOf?: Json[]; anyOf?: Json[] } } };
  } & Json;
  const items = base.properties.assets.items;
  type Variant = { properties: { component: { const: string } } & Json };
  if (!(items.oneOf ?? items.anyOf)) throw new Error('the sidecar schema has no asset variants');
  const isV2Only = (v: Variant) =>
    (V2_ONLY as readonly string[]).includes(v.properties.component.const);
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

  const v1 = clone(base);
  const v1Items = v1.properties.assets.items;
  const v1List = (v1Items.oneOf ?? v1Items.anyOf)!.filter((v) => !isV2Only(v as never));
  v1.properties.assets.items = { oneOf: v1List };

  const extra = {
    bindings: z.toJSONSchema(bindingList, { io: 'input' }),
    variables: z.toJSONSchema(generatorSchema.shape.variables, {
      io: 'input',
      unrepresentable: 'any',
    }),
    constraints: z.toJSONSchema(generatorSchema.shape.constraints, {
      io: 'input',
      unrepresentable: 'any',
    }),
    responseSpec: z.toJSONSchema(responseSpecSchema, { io: 'input', unrepresentable: 'any' }),
    explore: z.toJSONSchema(exploreSchema, { io: 'input', unrepresentable: 'any' }),
  };
  const strip = (s: Json) => {
    const rest = { ...s };
    delete rest.$schema;
    return rest;
  };
  const v2 = clone(base) as typeof base;
  const v2Items = v2.properties.assets.items;
  v2.properties.assets.items = {
    oneOf: (v2Items.oneOf ?? v2Items.anyOf)!.map((v) => {
      const variant = v as { properties: Json };
      for (const k of Object.keys(extra)) variant.properties[k] = { $ref: `#/$defs/${k}` };
      return variant;
    }),
  };
  (v2.properties as Json).handoffVersion = { type: 'integer', const: 2 };
  (v2 as Json).$defs = {
    ...((v2 as Json).$defs as Json | undefined),
    ...Object.fromEntries(Object.entries(extra).map(([k, s]) => [k, strip(s as Json)])),
  };
  return {
    v1: {
      ...v1,
      title: 'MathPath visual sidecar, handoff format 1',
      description: `19 components; \`expectedAnswer\` grades answer mode. ${MEANING}`,
    },
    v2: {
      ...v2,
      title: 'MathPath visual sidecar, handoff format 2',
      description: `All 26 components; adds bindings, variables, constraints, responseSpec and explore. ${MEANING}`,
    },
  };
}

/* ---------- capabilities ---------- */

const RESPONSE_TYPES = responseSpecSchema.options.map(
  (o) => (o as unknown as { shape: { type: { value: string } } }).shape.type.value,
);

/** What each component does not do yet; empty means nothing known is missing. */
const NOT_IMPLEMENTED: Partial<Record<ComponentName, string[]>> = {
  fraction_model: ['improper fractions and mixed numbers over several wholes'],
  percentage_grid: ['percentages above 100'],
  geometry_3d: [
    'adding or removing cubes by the learner',
    'drawing projections by the learner',
    'counting cubes from a front, top or side view (answer mode needs the isometric view)',
  ],
  geometry_constructor: [
    'conditions other than base, height, apexOffset, footPosition, side and topBase (for example three given sides or an angle)',
  ],
  angle_explorer: ['reflex angles (over 180°)'],
  coordinate_plot: ['graphs of functions'],
  unit_conversion: ['area units (cm², m²); volume is ml, cm3, l, dm3 and m3'],
  data_chart: ['value labels on a pictogram'],
};

/** Where each component is tested (paths in the repository). */
const EVIDENCE = {
  schemaAndMeaning: (c: ComponentName) =>
    (V2_ONLY as readonly string[]).includes(c)
      ? 'apps/api/src/content/visual/extra-components.test.ts'
      : 'apps/api/src/content/visual/visual.test.ts',
  serverGrading: 'apps/api/test/activities.e2e.test.ts',
  parametric: 'apps/api/test/parametric.e2e.test.ts',
  learnerRenderer: 'apps/web/components/activity-render.test.tsx',
  studio: 'apps/api/test/studio-visuals.e2e.test.ts',
  browser: 'tests/e2e/specs/web.activities.spec.ts',
  sample: (c: ComponentName) => `docs/contracts/examples/components/${c}.visual.json`,
};

function modesOf(c: ComponentName): string[] {
  if (c in Object.fromEntries(Object.entries(KEYED_SPEC).map(([, v]) => [v, 1])))
    return ['explore (graded: the learner sorts, matches or builds)'];
  const modes = ['display', 'explore'];
  if ((NUMERIC_ANSWER as readonly string[]).includes(c)) modes.push('answer');
  return modes;
}

function responseTypesOf(c: ComponentName): string[] {
  const keyed = Object.entries(KEYED_SPEC).find(([, comp]) => comp === c);
  if (keyed) return [keyed[0]];
  return RESPONSE_TYPES.filter((t) => !(t in KEYED_SPEC));
}

export function capabilities(): Json {
  return {
    capabilitiesVersion: 5,
    formats: {
      chapterFile: { schemaVersion: [1], schema: 'chapter-v1.schema.json' },
      visualSidecar: {
        handoffVersion: [1, 2],
        schemas: ['visual-sidecar-v1.schema.json', 'visual-sidecar-v2.schema.json'],
      },
      assetsIndex: { assetsIndexVersion: [1], schema: 'assets-index.schema.json' },
    },
    placements: ['topic_activity', 'question_visual', 'video_visual'],
    responseSpecTypes: RESPONSE_TYPES.map((t) => ({
      type: t,
      status: 'implemented',
      component: KEYED_SPEC[t] ?? 'any component without its own key',
      evidence: EVIDENCE.parametric,
    })),
    explore: {
      status: 'implemented',
      note: 'sliders (parameters) and read-outs; the server rebuilds the picture through the bindings',
      evidence: EVIDENCE.parametric,
    },
    interactiveFeatureFlag: {
      config: 'config/content.yaml interactive.enabled',
      default: false,
      note: 'learners see exercises only when it is on; switching it on is the owner’s decision',
    },
    review: {
      status: 'implemented',
      note: 'draft → in_review → approved → published; four-eyes unless adminSelfReview; interactive.requireReview',
      evidence: EVIDENCE.studio,
    },
    answerSecrecy: {
      status: 'implemented',
      note: 'in answer mode no learner payload holds the answer or a key: place_value sends the digits in their places (not the number), number_line the marker position, angle_explorer and protractor the ray direction, liquid_volume the level share; sorting, matching and construction keys are removed; grading uses the stored config on the server',
      evidence: 'apps/api/test/answer-secrecy.e2e.test.ts',
    },
    numberFormat: {
      status: 'implemented',
      note: 'learners see thousands grouped from five digits (uz/ru 5 938 263 with a no-break space, en 5,938,263) and a decimal comma in uz/ru; typed answers accept 500 000 with a space, no-break or narrow no-break space, 22,5 and 22.5; wrong groups (50 0000) are refused',
      evidence: 'packages/questions/src/answer.test.ts, apps/web/lib/number-format.test.ts',
    },
    reimport: {
      status: 'implemented',
      note: 'importing the same files again changes nothing (no draft rewritten, no audit entry); a topic whose stored question refs the file drops while adding new ones stops the import unless --allow-ref-changes',
      evidence: 'apps/api/test/importer.e2e.test.ts',
    },
    masteryContribution: {
      status: 'decided_off',
      note: 'interactive exercises move a topic to "learning" only; mastery comes from tests (owner’s decision 2026-12-08)',
    },
    components: COMPONENTS.map((c) => ({
      name: c,
      handoffVersions: (V2_ONLY as readonly string[]).includes(c) ? [2] : [1, 2],
      status: NOT_IMPLEMENTED[c] ? 'implemented_with_limits' : 'implemented',
      modes: modesOf(c),
      placements: ['topic_activity', 'question_visual', 'video_visual'],
      bindablePaths: BINDABLE[c],
      responseSpecTypes: responseTypesOf(c),
      v1ExpectedAnswer:
        (NUMERIC_ANSWER as readonly string[]).includes(c) && !V2_ONLY.includes(c as never),
      notImplemented: NOT_IMPLEMENTED[c] ?? [],
      evidence: {
        schemaAndMeaning: EVIDENCE.schemaAndMeaning(c),
        serverGrading: EVIDENCE.serverGrading,
        learnerRenderer: EVIDENCE.learnerRenderer,
        browser: EVIDENCE.browser,
        sample: EVIDENCE.sample(c),
      },
    })),
  };
}

/* ---------- manifest and coverage ---------- */

const manifestSchema = z.strictObject({
  manifestVersion: z.literal(1),
  trackSlug: z.string(),
  courseSlug: z.string(),
  chapters: z
    .array(
      z.strictObject({
        number: z.number().int().min(1),
        slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
        titleUz: z.string().min(1),
        bookPart: z.number().int().min(1).max(2),
        fileName: z.string().regex(/^\d{2}-[a-z0-9-]+\.json$/),
        topics: z
          .array(
            z.strictObject({
              number: z.string(),
              slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
              titleUz: z.string().min(1),
              printedPage: z.number().int().min(1),
              isFree: z.boolean(),
            }),
          )
          .min(1),
      }),
    )
    .length(13),
});
export type Manifest = z.infer<typeof manifestSchema>;

/** Chapter-level components from the specification (§6), in order of use. */
const CHAPTER_COMPONENTS: Record<number, ComponentName[]> = {
  1: ['place_value', 'number_line', 'data_chart'],
  2: ['step_solver', 'place_value', 'rate_table'],
  3: ['fraction_model', 'fraction_operation', 'number_line', 'step_solver', 'ratio_bar'],
  4: ['triangle_area', 'composite_area', 'geometry_constructor'],
  5: ['cube_volume', 'geometry_3d', 'liquid_volume', 'unit_conversion'],
  6: ['ratio_bar', 'rate_table', 'matching_pairs'],
  7: ['decimal_grid', 'place_value', 'number_line', 'step_solver', 'unit_conversion'],
  8: ['rate_table', 'ratio_bar', 'step_solver'],
  9: ['percentage_grid', 'fraction_model', 'decimal_grid', 'ratio_bar', 'rate_table'],
  10: ['average_balance', 'data_chart'],
  11: ['angle_explorer', 'protractor', 'angle_relationships'],
  12: ['geometry_constructor', 'polygon_angles', 'protractor'],
  13: ['quadrilateral_explorer', 'geometry_constructor', 'polygon_angles'],
};

/** Known gaps by topic slug: what the textbook asks that no component does yet. */
const TOPIC_GAPS: Record<string, string> = {
  'draw-solids-isometric':
    'the learner cannot draw solids; geometry_3d shows them and asks about them',
  'draw-solid-views': 'the learner cannot draw views; geometry_3d shows front, top and side views',
};

export function manifest(source: unknown): { manifest: Json; problems: string[] } {
  const m = manifestSchema.parse(source);
  const problems: string[] = [];
  const topics = new Set<string>();
  const chapters = new Set<string>();
  let count = 0;
  for (const c of m.chapters) {
    if (chapters.has(c.slug)) problems.push(`chapter slug ${c.slug} is used twice`);
    chapters.add(c.slug);
    if (!c.fileName.startsWith(`${String(c.number).padStart(2, '0')}-${c.slug}`))
      problems.push(`chapter ${c.number}: fileName ${c.fileName} does not match its slug`);
    for (const t of c.topics) {
      count += 1;
      if (topics.has(t.slug)) problems.push(`topic slug ${t.slug} is used twice`);
      topics.add(t.slug);
    }
  }
  if (count !== 65) problems.push(`expected 65 topics, found ${count}`);
  return {
    manifest: {
      ...m,
      checkedBy: 'apps/api/src/content/contracts.ts',
      repositoryIdentifiers: {
        trackSlug: m.trackSlug,
        courseSlug: m.courseSlug,
        note: 'Imports create track school-maths / course grade-5. The demo seed (`pnpm db:seed`) uses another track (school) with a chapter "fractions"; the two courses do not share rows. Slugs follow the importer rule ^[a-z0-9-]{2,60}$.',
      },
      topicCount: count,
    },
    problems,
  };
}

export function coverage(source: unknown): Json {
  const m = manifestSchema.parse(source);
  const caps = new Map(
    (
      capabilities().components as {
        name: string;
        responseSpecTypes: string[];
        notImplemented: string[];
      }[]
    ).map((c) => [c.name, c]),
  );
  return {
    coverageVersion: 1,
    note: 'Components per topic come from the chapter table of the specification (§6); the content author picks 1 to 3 per topic. Every listed component is implemented; limits and gaps are named.',
    topics: m.chapters.flatMap((c) =>
      c.topics.map((t) => {
        const components = CHAPTER_COMPONENTS[c.number]!;
        return {
          chapter: c.number,
          chapterSlug: c.slug,
          topic: t.number,
          topicSlug: t.slug,
          components: components.map((name) => ({
            name,
            status: caps.get(name)!.notImplemented.length
              ? 'implemented_with_limits'
              : 'implemented',
            responseSpecTypes: caps.get(name)!.responseSpecTypes,
          })),
          gaps: TOPIC_GAPS[t.slug] ? [TOPIC_GAPS[t.slug]] : [],
        };
      }),
    ),
  };
}

/** Every generated contract file, by name. */
export function buildContracts(manifestSource: unknown): Record<string, Json> {
  const sidecar = sidecarSchemas();
  const built = manifest(manifestSource);
  if (built.problems.length) throw new Error(built.problems.join('\n'));
  return {
    'chapter-v1.schema.json': toSchema(
      chapterFile,
      'MathPath chapter file, schemaVersion 1',
      `A chapter with its topics, lessons and question templates. ${MEANING}`,
    ),
    'visual-sidecar-v1.schema.json': sidecar.v1,
    'visual-sidecar-v2.schema.json': sidecar.v2,
    'assets-index.schema.json': toSchema(
      assetsIndex,
      'MathPath assets index, version 1',
      `Pictures and videos of a chapter with their hashes and links. ${MEANING}`,
    ),
    'mathpath-capabilities.json': capabilities(),
    'grade-5-manifest.json': built.manifest,
    'coverage-matrix.json': coverage(manifestSource),
  };
}
