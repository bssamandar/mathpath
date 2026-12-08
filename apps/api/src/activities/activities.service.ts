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
import { type Database, type LocalisedText, newId } from '@mathpath/db';
import { Rational } from '@mathpath/questions';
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
import { pickText } from '../content/documents';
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
] as const;
const supported = (c: string): boolean => (SUPPORTED as readonly string[]).includes(c);

export interface LearnerActivity {
  revisionId: string;
  ref: string;
  component: string;
  mode: 'explore' | 'answer';
  /** What the learner does: type a number, sort, match, construct, or just look. */
  kind: 'number' | 'drag_drop' | 'matching' | 'construct' | 'explore';
  supported: boolean;
  prompt: string;
  /** What the drawing needs. Never holds the expected answer. */
  config: Record<string, unknown>;
  /** The unit shown beside the answer box, for `answer` exercises. */
  unit: string | null;
  done: boolean;
}

export interface Grade {
  /** Null for an `explore` exercise. */
  correct: boolean | null;
  /** Why an answer was refused: `format` (not a number) or `unit`. */
  reason?: 'format' | 'unit';
  triesLeft: number;
}

export type LearnerAnswer = AnswerBody;

/** `3/4`, `0.75` and `0,75` are all fine; anything else is a format error. */
export function readNumber(raw: string): Rational | null {
  return Rational.parse(raw.trim().replace(',', '.'));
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

function kindOf(component: string, mode: string): LearnerActivity['kind'] {
  if (component === 'drag_drop') return 'drag_drop';
  if (component === 'matching_pairs') return 'matching';
  if (component === 'geometry_constructor') return 'construct';
  return mode === 'answer' ? 'number' : 'explore';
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
    return rows.map((r) => ({
      revisionId: r.id,
      ref: r.external_ref,
      component: r.component,
      mode: r.mode === 'answer' || isKeyed(r.component) ? 'answer' : 'explore',
      kind: kindOf(r.component, r.mode),
      supported: supported(r.component),
      prompt: pickText(r.prompt as LocalisedText, locale, this.rules.defaultLocale),
      // A sorting, matching or construction config holds its own key: strip it.
      config: isKeyed(r.component)
        ? learnerView(r.component, r.config, `${userId}:${r.id}`, locale, this.rules.defaultLocale)
        : r.config,
      unit: typeof r.expected_answer?.unit === 'string' ? r.expected_answer.unit : null,
      done: done.has(r.id),
    }));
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
        't.id as topic_id',
        't.is_free',
      ])
      .where('r.id', '=', revisionId)
      .where('r.status', '=', 'published')
      .where('r.placement', '=', 'topic_activity')
      .executeTakeFirst();
    if (!rev || !supported(rev.component)) throw notFound();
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
      let result: { correct: boolean | null; reason?: 'format' | 'unit' } = { correct: null };
      const seed = `${userId}:${revisionId}`;
      if (rev.component === 'drag_drop') result = { correct: gradeDragDrop(rev.config, given) };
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
      if (rev.status !== 'draft' && rev.status !== 'approved') {
        throw new ProblemException(409, 'VISUAL_NOT_PUBLISHABLE', 'Only a draft can be published.');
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
