/**
 * Interactive exercises for learners (docs/interactive-upgrade.md).
 *
 * A learner gets the published `topic_activity` exercises of a topic, never
 * the stored expected answer, and every answer is graded here with exact
 * arithmetic (a browser is never trusted to say "correct"). Staff publish a
 * checked revision; a published revision is frozen, so what a learner saw is
 * what is graded.
 *
 * Only components with a renderer are marked `supported`. The others are
 * listed so the lesson can say "coming soon" without a gap in the order.
 */
import type { AppConfig } from '@mathpath/config';
import { randomUUID } from 'node:crypto';
import { type Database, type LocalisedText, newId } from '@mathpath/db';
import { Rational, readNumber as readLearnerNumber } from '@mathpath/questions';
import type { Kysely } from 'kysely';
import type { AuditService } from '../audit/audit.service';
import type { Clock } from '../common/clock';
import { ProblemException } from '../common/problem';
import type { Entitlements } from '../content/catalogue.service';
import type { LearningService } from '../learning/learning.service';
import {
  type AnswerBody,
  gradeConstruction,
  gradeDragDrop,
  gradeMatching,
  isKeyed,
  learnerView,
} from './grading';
import { studentConfig } from './student-config';
import { pickText } from '../content/documents';
import { type Binding, BindingError, materialize } from '../content/visual/bindings';
import {
  drawInstance,
  generatorBody,
  ExploreError,
  exploreAt,
  type Explore,
  type ExploreResult,
  exploreSchema,
  generatorSchema,
  isChoiceSpec,
  markAnswer,
  renderPrompt,
  responseSpecSchema,
  unitOf,
  type ResponseSpec,
} from '../content/visual/generated';
import { choiceView, gradeChoice } from './choices';
import type { ComponentName } from '../content/visual/handoff-v1';
import type { StudioActor } from '../content/studio.service';

/** Components the learner screens can draw and grade today (grows with each phase). */
export const SUPPORTED = [
  'triangle_area',
  'number_line',
  'fraction_model',
  'place_value',
  'fraction_operation',
  'decimal_grid',
  'percentage_grid',
  'step_solver',
  'average_balance',
  'composite_area',
  'quadrilateral_explorer',
  'ratio_bar',
  'angle_explorer',
  'protractor',
  'cube_volume',
  'geometry_3d',
  'drag_drop',
  'matching_pairs',
  'geometry_constructor',
  'data_chart',
  'coordinate_plot',
  'angle_relationships',
  'polygon_angles',
  'unit_conversion',
  'rate_table',
  'liquid_volume',
] as const;
const supported = (c: string): boolean => (SUPPORTED as readonly string[]).includes(c);

/** The stored fields of an exercise that a learner's view is built from. */
export interface PreviewRow {
  id: string;
  external_ref: string;
  component: string;
  mode: string;
  prompt: unknown;
  config: Record<string, unknown>;
  expected_answer: Record<string, unknown> | null;
  bindings: unknown;
  response_spec: Record<string, unknown> | null;
  explore: Record<string, unknown> | null;
}

export interface LearnerActivity {
  revisionId: string;
  ref: string;
  component: string;
  mode: 'explore' | 'answer';
  /** What the learner does: type a number, sort, match, construct, or just look. */
  kind:
    | 'number'
    | 'drag_drop'
    | 'matching'
    | 'construct'
    | 'explore'
    | 'choice'
    | 'multi'
    | 'order';
  /** Choice, multiple-choice and ordering: ids and text in this learner's order, no key. */
  options?: { id: string; text: string }[];
  supported: boolean;
  prompt: string;
  /** What the drawing needs. Never holds the expected answer. */
  config: Record<string, unknown>;
  /** The unit shown beside the answer box, for `answer` exercises. */
  unit: string | null;
  done: boolean;
  /** The issued instance of a generated exercise; send it back with the answer. */
  instanceId: string | null;
  /** A parametric explore exercise: sliders, and read-outs at the starting position. */
  explore?: {
    parameters: {
      name: string;
      label: string;
      min: number;
      max: number;
      step: number;
      value: number;
      unit?: string;
    }[];
    readouts: { label: string; value: string; unit?: string }[];
  };
}

export interface Grade {
  /** Null for an `explore` exercise. */
  correct: boolean | null;
  /** Why an answer was refused: `format` (not a number) or `unit`. */
  reason?: 'format' | 'unit' | 'not_simplified' | 'form';
  triesLeft: number;
}

export type LearnerAnswer = AnswerBody;

/**
 * `3/4`, `0.75`, `0,75`, `1 2/3` and grouped thousands (`500 000`, also with a
 * no-break or narrow no-break space) are all fine; anything else is a format
 * error. The same reader as tests and generated exercises (packages/questions).
 */
export function readNumber(raw: string): Rational | null {
  return readLearnerNumber(raw)?.value ?? null;
}

/** Exact comparison of a learner's answer with the stored one. */
export function gradeAnswer(
  expected: { value: number; unit?: string },
  given: LearnerAnswer,
): { correct: boolean; reason?: 'format' | 'unit' } {
  const parsed = given.value === undefined ? null : readNumber(given.value);
  if (!parsed) return { correct: false, reason: 'format' };
  const want = Rational.parse(String(expected.value));
  if (!want) throw new Error('stored expected answer is not a number');
  if (expected.unit !== undefined && given.unit !== expected.unit) {
    return { correct: false, reason: 'unit' };
  }
  return { correct: parsed.equals(want) };
}

function kindOf(
  component: string,
  mode: string,
  spec: ResponseSpec | null,
): LearnerActivity['kind'] {
  if (spec?.type === 'single_choice') return 'choice';
  if (spec?.type === 'multiple_choice') return 'multi';
  if (spec?.type === 'ordering') return 'order';
  if (component === 'drag_drop') return 'drag_drop';
  if (component === 'matching_pairs') return 'matching';
  if (component === 'geometry_constructor') return 'construct';
  return mode === 'answer' ? 'number' : 'explore';
}

/** Fills `{expr}` placeholders in the texts of a sorting or matching config. */
export function renderConfigText(
  component: string,
  config: Record<string, unknown>,
  params: Record<string, string>,
): Record<string, unknown> {
  const text = (t: Record<string, string>) => renderPrompt(t, params);
  if (component === 'drag_drop') {
    const c = config as unknown as {
      items: { id: string; text: Record<string, string> }[];
      targets: { id: string; text: Record<string, string>; itemIds: string[] }[];
    };
    return {
      items: c.items.map((i) => ({ ...i, text: text(i.text) })),
      targets: c.targets.map((x) => ({ ...x, text: text(x.text) })),
    };
  }
  if (component === 'matching_pairs') {
    const c = config as unknown as {
      pairs: { left: Record<string, string>; right: Record<string, string> }[];
    };
    return { pairs: c.pairs.map((p) => ({ left: text(p.left), right: text(p.right) })) };
  }
  return config;
}

function exploreView(
  e: Explore,
  values: Record<string, number>,
  at: ExploreResult,
  locale: string,
  fallback: string,
): NonNullable<LearnerActivity['explore']> {
  return {
    parameters: e.parameters.map((p) => ({
      name: p.name,
      label: pickText(p.label, locale, fallback),
      min: p.min,
      max: p.max,
      step: p.step,
      value: values[p.name]!,
      ...(p.unit ? { unit: p.unit } : {}),
    })),
    readouts: at.readouts.map((x) => ({
      label: pickText(x.label, locale, fallback),
      value: x.value,
      ...(x.unit ? { unit: x.unit } : {}),
    })),
  };
}

const notFound = () =>
  new ProblemException(404, 'ACTIVITY_NOT_FOUND', 'This exercise does not exist.');

export class ActivitiesService {
  constructor(
    private readonly db: Kysely<Database>,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly entitlements: Entitlements,
    private readonly rules: AppConfig['content'],
    private readonly learning: LearningService,
  ) {}

  /** The stored config as one instance shows it: bindings applied, `{expr}` text filled. */
  private instanceConfig(
    r: { component: string; mode: string; config: Record<string, unknown>; bindings: unknown },
    params: Record<string, string>,
  ): Record<string, unknown> {
    const bindings = (r.bindings ?? []) as Binding[];
    const config = bindings.length
      ? materialize(r.component as ComponentName, r.config, bindings, params, r.mode === 'answer')
      : r.config;
    return renderConfigText(r.component, config, params);
  }

  get enabled(): boolean {
    return this.rules.interactive.enabled;
  }

  /** GET /topics/{topicId}/activities */
  async forTopic(userId: string, topicId: string, locale: string): Promise<LearnerActivity[]> {
    if (!this.enabled) return [];
    const topic = await this.db
      .selectFrom('topics')
      .select(['id', 'is_free'])
      .where('id', '=', topicId)
      .executeTakeFirst();
    if (!topic) throw new ProblemException(404, 'TOPIC_NOT_FOUND', 'This topic does not exist.');
    if (!topic.is_free && !(await this.entitlements.hasAccess(userId, topicId))) {
      throw new ProblemException(402, 'PAYMENT_REQUIRED', 'This topic is part of a paid plan.');
    }
    const rows = await this.db
      .selectFrom('visual_assets as a')
      .innerJoin('visual_asset_revisions as r', 'r.asset_id', 'a.id')
      .select([
        'r.id',
        'a.external_ref',
        'r.component',
        'r.mode',
        'r.prompt',
        'r.config',
        'r.expected_answer',
        'r.bindings',
        'r.generator',
        'r.response_spec',
        'r.explore',
      ])
      .where('a.topic_id', '=', topicId)
      .where('r.status', '=', 'published')
      .where('r.placement', '=', 'topic_activity')
      .orderBy('r.published_at')
      .orderBy('a.external_ref')
      .execute();
    const done = new Set(
      (rows.length
        ? await this.db
            .selectFrom('activity_attempts')
            .select('revision_id')
            .where('user_id', '=', userId)
            .where(
              'revision_id',
              'in',
              rows.map((r) => r.id),
            )
            .where((eb) => eb.or([eb('correct', '=', true), eb('correct', 'is', null)]))
            .execute()
        : []
      ).map((r) => r.revision_id),
    );
    const views: LearnerActivity[] = [];
    for (const r of rows) {
      const instance = r.generator ? await this.instanceFor(userId, r.id, false) : null;
      views.push(this.view(r, userId, locale, instance, done.has(r.id)));
    }
    return views;
  }

  /**
   * The learner's current instance of a generated exercise: the latest one
   * they were issued, or a new one (`fresh`, or the first visit). Numbers are
   * drawn here, on the server, from a seed the browser never chooses.
   */
  private async instanceFor(
    userId: string,
    revisionId: string,
    fresh: boolean,
  ): Promise<{ id: string; seed: string; params: Record<string, string> }> {
    if (!fresh) {
      const last = await this.db
        .selectFrom('activity_instances')
        .select(['id', 'seed', 'params'])
        .where('user_id', '=', userId)
        .where('revision_id', '=', revisionId)
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(1)
        .executeTakeFirst();
      if (last) return last;
    }
    const rev = await this.db
      .selectFrom('visual_asset_revisions')
      .select(['generator', 'response_spec'])
      .where('id', '=', revisionId)
      .executeTakeFirstOrThrow();
    const body = generatorBody(
      generatorSchema.parse(rev.generator),
      rev.response_spec ? responseSpecSchema.parse(rev.response_spec) : null,
    );
    const seed = randomUUID();
    const { params } = drawInstance(body, seed);
    const id = newId();
    await this.db
      .insertInto('activity_instances')
      .values({
        id,
        user_id: userId,
        revision_id: revisionId,
        seed,
        params: JSON.stringify(params),
      })
      .execute();
    return { id, seed, params };
  }

  /** What a stored or unsaved exercise looks like to a learner, for the Studio preview. */
  previewView(
    r: PreviewRow,
    locale: string,
    instance: { id: string; seed: string; params: Record<string, string> } | null,
  ): LearnerActivity {
    return this.view(r, 'preview', locale, instance, false);
  }

  /** What one exercise looks like to one learner (an instance, for a generated one). */
  private view(
    r: {
      id: string;
      external_ref: string;
      component: string;
      mode: string;
      prompt: unknown;
      config: Record<string, unknown>;
      expected_answer: Record<string, unknown> | null;
      bindings: unknown;
      response_spec: Record<string, unknown> | null;
      explore: Record<string, unknown> | null;
    },
    userId: string,
    locale: string,
    instance: { id: string; seed: string; params: Record<string, string> } | null,
    done: boolean,
  ): LearnerActivity {
    let config = r.config;
    let prompt = pickText(r.prompt as LocalisedText, locale, this.rules.defaultLocale);
    let unit = typeof r.expected_answer?.unit === 'string' ? r.expected_answer.unit : null;
    let ok = supported(r.component);
    const spec = r.response_spec ? responseSpecSchema.parse(r.response_spec) : null;
    let options: { id: string; text: string }[] | undefined;
    if (instance) {
      prompt = pickText(
        renderPrompt(r.prompt as Record<string, string>, instance.params),
        locale,
        this.rules.defaultLocale,
      );
      unit = unitOf(spec) ?? null;
      try {
        const bindings = (r.bindings ?? []) as Binding[];
        if (bindings.length) {
          config = materialize(
            r.component as ComponentName,
            r.config,
            bindings,
            instance.params,
            r.mode === 'answer',
          );
        }
        config = renderConfigText(r.component, config, instance.params);
      } catch (error) {
        // Never draw a picture that disagrees with the numbers: this exercise is not offered.
        if (!(error instanceof BindingError)) throw error;
        ok = false;
      }
    }
    let explore: LearnerActivity['explore'];
    if (r.explore) {
      try {
        const e = exploreSchema.parse(r.explore);
        const start = Object.fromEntries(e.parameters.map((p) => [p.name, p.initial]));
        const at = exploreAt(
          r.component as ComponentName,
          r.config,
          (r.bindings ?? []) as Binding[],
          e,
          start,
        );
        config = at.config;
        explore = exploreView(e, start, at, locale, this.rules.defaultLocale);
      } catch {
        ok = false;
      }
    }
    if (spec && isChoiceSpec(spec)) {
      try {
        options = choiceView(
          spec as never,
          instance?.params ?? {},
          instance?.seed ?? `${userId}:${r.id}`,
          locale,
          this.rules.defaultLocale,
        );
      } catch {
        ok = false;
      }
    }
    return {
      revisionId: r.id,
      ref: r.external_ref,
      component: r.component,
      mode: r.mode === 'answer' || isKeyed(r.component) ? 'answer' : 'explore',
      kind: kindOf(r.component, r.mode, spec),
      ...(options ? { options } : {}),
      ...(explore ? { explore } : {}),
      supported: ok,
      prompt,
      // A sorting, matching or construction config holds its own key: strip it.
      config: isKeyed(r.component)
        ? learnerView(
            r.component,
            config,
            instance?.seed ?? `${userId}:${r.id}`,
            locale,
            this.rules.defaultLocale,
          )
        : studentConfig(r.component, r.mode, config),
      unit,
      done,
      instanceId: instance?.id ?? null,
    };
  }

  /** POST /activities/{revisionId}/instances: "new task" for a generated exercise. */
  async newInstance(userId: string, revisionId: string, locale: string): Promise<LearnerActivity> {
    if (!this.enabled) throw notFound();
    const r = await this.db
      .selectFrom('visual_asset_revisions as r')
      .innerJoin('visual_assets as a', 'a.id', 'r.asset_id')
      .innerJoin('topics as t', 't.id', 'a.topic_id')
      .select([
        'r.id',
        'a.external_ref',
        'r.component',
        'r.mode',
        'r.prompt',
        'r.config',
        'r.expected_answer',
        'r.bindings',
        'r.generator',
        'r.response_spec',
        'r.explore',
        't.id as topic_id',
        't.is_free',
      ])
      .where('r.id', '=', revisionId)
      .where('r.status', '=', 'published')
      .where('r.placement', '=', 'topic_activity')
      .executeTakeFirst();
    if (!r || !r.generator || !supported(r.component)) throw notFound();
    if (!r.is_free && !(await this.entitlements.hasAccess(userId, r.topic_id))) {
      throw new ProblemException(402, 'PAYMENT_REQUIRED', 'This topic is part of a paid plan.');
    }
    const since = new Date(this.clock.now().getTime() - 24 * 3600 * 1000);
    const issued = Number(
      (
        await this.db
          .selectFrom('activity_instances')
          .select((eb) => eb.fn.countAll().as('n'))
          .where('user_id', '=', userId)
          .where('revision_id', '=', revisionId)
          .where('created_at', '>', since)
          .executeTakeFirstOrThrow()
      ).n,
    );
    if (issued >= this.rules.interactive.maxTriesPerDay) {
      throw new ProblemException(429, 'ACTIVITY_TRY_LIMIT', 'Too many tasks. Try again tomorrow.');
    }
    const instance = await this.instanceFor(userId, revisionId, true);
    const solved = await this.db
      .selectFrom('activity_attempts')
      .select('id')
      .where('user_id', '=', userId)
      .where('revision_id', '=', revisionId)
      .where('correct', '=', true)
      .limit(1)
      .executeTakeFirst();
    return this.view(r, userId, locale, instance, Boolean(solved));
  }

  /** POST /activities/{revisionId}/explore: moves the sliders; nothing is stored. */
  async explore(
    userId: string,
    revisionId: string,
    values: Record<string, number>,
    locale: string,
  ): Promise<{
    config: Record<string, unknown>;
    explore: NonNullable<LearnerActivity['explore']>;
  }> {
    if (!this.enabled) throw notFound();
    const r = await this.db
      .selectFrom('visual_asset_revisions as r')
      .innerJoin('visual_assets as a', 'a.id', 'r.asset_id')
      .innerJoin('topics as t', 't.id', 'a.topic_id')
      .select([
        'r.component',
        'r.config',
        'r.bindings',
        'r.explore',
        't.id as topic_id',
        't.is_free',
      ])
      .where('r.id', '=', revisionId)
      .where('r.status', '=', 'published')
      .where('r.placement', '=', 'topic_activity')
      .executeTakeFirst();
    if (!r || !r.explore || !supported(r.component)) throw notFound();
    if (!r.is_free && !(await this.entitlements.hasAccess(userId, r.topic_id))) {
      throw new ProblemException(402, 'PAYMENT_REQUIRED', 'This topic is part of a paid plan.');
    }
    const e = exploreSchema.parse(r.explore);
    try {
      const at = exploreAt(
        r.component as ComponentName,
        r.config,
        (r.bindings ?? []) as Binding[],
        e,
        values,
      );
      return {
        config: at.config,
        explore: exploreView(e, values, at, locale, this.rules.defaultLocale),
      };
    } catch (error) {
      if (error instanceof ExploreError || error instanceof BindingError)
        throw new ProblemException(400, 'EXPLORE_VALUE_INVALID', error.message);
      throw error;
    }
  }

  /** POST /activities/{revisionId}/attempts */
  async attempt(userId: string, revisionId: string, given: LearnerAnswer): Promise<Grade> {
    if (!this.enabled) throw notFound();
    const rev = await this.db
      .selectFrom('visual_asset_revisions as r')
      .innerJoin('visual_assets as a', 'a.id', 'r.asset_id')
      .innerJoin('topics as t', 't.id', 'a.topic_id')
      .select([
        'r.id',
        'r.mode',
        'r.component',
        'r.config',
        'r.expected_answer',
        'r.bindings',
        'r.generator',
        'r.response_spec',
        't.id as topic_id',
        't.is_free',
      ])
      .where('r.id', '=', revisionId)
      .where('r.status', '=', 'published')
      .where('r.placement', '=', 'topic_activity')
      .executeTakeFirst();
    if (!rev || !supported(rev.component)) throw notFound();
    // A generated exercise is graded against the instance the server issued, never a browser value.
    let instance: { id: string; seed: string } | null = null;
    if (rev.generator) {
      instance =
        (given.instanceId &&
          (await this.db
            .selectFrom('activity_instances')
            .select(['id', 'seed'])
            .where('id', '=', given.instanceId)
            .where('user_id', '=', userId)
            .where('revision_id', '=', revisionId)
            .executeTakeFirst())) ||
        null;
      if (!instance) {
        throw new ProblemException(
          404,
          'ACTIVITY_INSTANCE_NOT_FOUND',
          'This task was not issued to you. Open the exercise again.',
        );
      }
    }
    if (!rev.is_free && !(await this.entitlements.hasAccess(userId, rev.topic_id))) {
      throw new ProblemException(402, 'PAYMENT_REQUIRED', 'This topic is part of a paid plan.');
    }
    const since = new Date(this.clock.now().getTime() - 24 * 3600 * 1000);
    return this.db.transaction().execute(async (trx) => {
      const used = Number(
        (
          await trx
            .selectFrom('activity_attempts')
            .select((eb) => eb.fn.countAll().as('n'))
            .where('user_id', '=', userId)
            .where('revision_id', '=', revisionId)
            .where('created_at', '>', since)
            .executeTakeFirstOrThrow()
        ).n,
      );
      const limit = this.rules.interactive.maxTriesPerDay;
      if (used >= limit) {
        throw new ProblemException(
          429,
          'ACTIVITY_TRY_LIMIT',
          'Too many tries. Try again tomorrow.',
        );
      }
      let result: { correct: boolean | null; reason?: Grade['reason'] } = { correct: null };
      const seed = `${userId}:${revisionId}`;
      const attemptSpec = rev.response_spec ? responseSpecSchema.parse(rev.response_spec) : null;
      if (attemptSpec && isChoiceSpec(attemptSpec)) {
        let params: Record<string, string> = {};
        if (instance) {
          params = drawInstance(
            generatorBody(generatorSchema.parse(rev.generator), attemptSpec),
            instance.seed,
          ).params;
        }
        const verdict = gradeChoice(attemptSpec as never, params, given);
        result = verdict === null ? { correct: false, reason: 'format' } : { correct: verdict };
      } else if (rev.generator && instance && isKeyed(rev.component)) {
        const { params } = drawInstance(
          generatorBody(generatorSchema.parse(rev.generator), attemptSpec),
          instance.seed,
        );
        const config = this.instanceConfig(rev, params);
        result =
          rev.component === 'drag_drop'
            ? { correct: gradeDragDrop(config, given) }
            : rev.component === 'matching_pairs'
              ? { correct: gradeMatching(config, instance.seed, given) }
              : { correct: gradeConstruction(config, given) };
      } else if (rev.generator && instance) {
        if (rev.mode === 'answer') {
          const spec = responseSpecSchema.parse(rev.response_spec);
          const { answerKey } = drawInstance(
            generatorBody(generatorSchema.parse(rev.generator), spec),
            instance.seed,
          );
          if (given.value === undefined) result = { correct: false, reason: 'format' };
          else if (unitOf(spec) !== undefined && given.unit !== unitOf(spec))
            result = { correct: false, reason: 'unit' };
          else {
            const mark = markAnswer(answerKey, given.value);
            result =
              mark.reason === 'unreadable'
                ? { correct: false, reason: 'format' }
                : mark.reason === 'not_simplified' || mark.reason === 'form'
                  ? { correct: false, reason: mark.reason }
                  : { correct: mark.correct };
          }
        }
      } else if (rev.component === 'drag_drop')
        result = { correct: gradeDragDrop(rev.config, given) };
      else if (rev.component === 'matching_pairs')
        result = { correct: gradeMatching(rev.config, seed, given) };
      else if (rev.component === 'geometry_constructor')
        result = { correct: gradeConstruction(rev.config, given) };
      else if (rev.mode === 'answer') {
        result = gradeAnswer(rev.expected_answer as { value: number; unit?: string }, given);
      }
      // A refused format is not a try: a typo should not cost one.
      if (result.reason !== 'format') {
        await trx
          .insertInto('activity_attempts')
          .values({
            id: newId(),
            user_id: userId,
            revision_id: revisionId,
            instance_id: instance?.id ?? null,
            answer: rev.mode === 'answer' || isKeyed(rev.component) ? JSON.stringify(given) : null,
            correct: result.correct,
          })
          .execute();
      }
      // Finishing an exercise counts as starting the topic in the learner's progress.
      if (result.correct !== false) await this.learning.markLearning(trx, userId, rev.topic_id);
      const spent = result.reason === 'format' ? used : used + 1;
      return { ...result, triesLeft: Math.max(0, limit - spent) };
    });
  }

  /** GET /studio/topics/{topicId}/visuals: every exercise of a topic with its latest revision. */
  async studioList(topicId: string) {
    const rows = await this.db
      .selectFrom('visual_assets as a')
      .innerJoin('visual_asset_revisions as r', 'r.asset_id', 'a.id')
      .select([
        'r.id as revisionId',
        'a.external_ref as ref',
        'r.revision_no as revisionNo',
        'r.status',
        'r.component',
        'r.placement',
        'r.mode',
        'r.published_at as publishedAt',
      ])
      .where('a.topic_id', '=', topicId)
      .where('r.status', '<>', 'archived')
      .orderBy('a.external_ref')
      .orderBy('r.revision_no', 'desc')
      .execute();
    return rows.map((r) => ({
      ...r,
      supported: supported(r.component),
      publishedAt: r.publishedAt?.toISOString() ?? null,
    }));
  }

  /**
   * POST /studio/visual-revisions/{id}/publish. The revision must already
   * have passed the importer's checks (that is the only way it gets stored).
   * The previous published revision of the same exercise is archived in the
   * same transaction, so learners never see two.
   */
  async publish(actor: StudioActor, revisionId: string): Promise<{ status: 'published' }> {
    await this.db.transaction().execute(async (trx) => {
      const rev = await trx
        .selectFrom('visual_asset_revisions')
        .select(['id', 'asset_id', 'status'])
        .where('id', '=', revisionId)
        .forUpdate()
        .executeTakeFirst();
      if (!rev) throw notFound();
      if (rev.status === 'published') return;
      const reviewed = this.rules.interactive.requireReview === true;
      if (
        reviewed ? rev.status !== 'approved' : rev.status !== 'draft' && rev.status !== 'approved'
      ) {
        throw new ProblemException(
          409,
          'VISUAL_NOT_PUBLISHABLE',
          reviewed
            ? 'Only an approved revision can be published: send it to review first.'
            : 'Only a draft can be published.',
        );
      }
      await trx
        .updateTable('visual_asset_revisions')
        .set({ status: 'archived' })
        .where('asset_id', '=', rev.asset_id)
        .where('status', '=', 'published')
        .execute();
      await trx
        .updateTable('visual_asset_revisions')
        .set({ status: 'published', published_at: this.clock.now() })
        .where('id', '=', revisionId)
        .execute();
      await this.audit.record(
        {
          action: 'visual.publish',
          actorId: actor.userId,
          actorRoles: actor.roles,
          targetType: 'visual_revision',
          targetId: revisionId,
        },
        trx,
      );
    });
    return { status: 'published' };
  }
}
