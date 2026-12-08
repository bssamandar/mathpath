/**
 * Studio screens for visuals: check an exercise while it is typed, see up to
 * 20 of its variants in both languages, save it as a draft, send it to review.
 *
 * Nothing here has its own rules: a visual is checked by the same code the
 * importer uses (`checkSidecar`), saved by the same code (`applyVisualImport`),
 * so a Studio draft and an imported draft are identical.
 */
import type { AppConfig } from '@mathpath/config';
import type { Database } from '@mathpath/db';
import type { Kysely } from 'kysely';
import { z } from 'zod';
import type { AuditService } from '../audit/audit.service';
import { ProblemException } from '../common/problem';
import type { ChapterFile } from '../content/importer';
import type { StudioActor } from '../content/studio.service';
import { type CanonicalVisual, checkSidecar, hasErrors, type Issue } from '../content/visual/check';
import { drawInstance, generatorBody } from '../content/visual/generated';
import { applyVisualImport, planVisualImport } from '../content/visual/import';
import { expectedFor } from '../content/visual/semantics';
import type { VisualAsset } from '../content/visual/handoff-v1';
import type { ActivitiesService, LearnerActivity, PreviewRow } from './activities.service';

export const studioAssetInput = z.object({
  handoffVersion: z.union([z.literal(1), z.literal(2)]),
  asset: z.record(z.string(), z.unknown()),
  variants: z.number().int().min(0).max(20).optional(),
});
export type StudioAssetInput = z.infer<typeof studioAssetInput>;

const LOCALES = ['uz-Latn', 'ru'] as const;

export interface VariantView {
  seed: string;
  params: Record<string, string>;
  /** For the author only: what a correct answer is. */
  answer: string | null;
  views: Record<string, LearnerActivity>;
}

export interface CheckResult {
  ok: boolean;
  issues: Issue[];
  canonical: Omit<CanonicalVisual, 'hash'> | null;
  variants: VariantView[];
}

const wrongState = (status: string, wanted: string) =>
  new ProblemException(409, 'VISUAL_STATE_CONFLICT', `A ${status} revision cannot be ${wanted}.`);

export class StudioVisualsService {
  constructor(
    private readonly db: Kysely<Database>,
    private readonly audit: AuditService,
    private readonly activities: ActivitiesService,
    private readonly rules: AppConfig['content'],
  ) {}

  /** The topic with the slugs the checker needs, and the questions an exercise may be tied to. */
  private async context(topicId: string): Promise<{ topicSlug: string; chapter: ChapterFile }> {
    const topic = await this.db
      .selectFrom('topics as p')
      .innerJoin('chapters as ch', 'ch.id', 'p.chapter_id')
      .innerJoin('courses as c', 'c.id', 'ch.course_id')
      .innerJoin('tracks as t', 't.id', 'c.track_id')
      .select([
        'p.id',
        'p.slug',
        'ch.slug as chapterSlug',
        'c.slug as courseSlug',
        't.slug as trackSlug',
      ])
      .where('p.id', '=', topicId)
      .executeTakeFirst();
    if (!topic) throw new ProblemException(404, 'TOPIC_NOT_FOUND', 'This topic does not exist.');
    const templates = await this.db
      .selectFrom('question_templates')
      .select(['id', 'external_ref'])
      .where('topic_id', '=', topicId)
      .where('external_ref', 'is not', null)
      .execute();
    const questions: { externalRef: string; type: string; body: Record<string, unknown> }[] = [];
    for (const q of templates) {
      const v = await this.db
        .selectFrom('question_template_versions')
        .select(['type', 'body'])
        .where('template_id', '=', q.id)
        .orderBy('version_no', 'desc')
        .limit(1)
        .executeTakeFirst();
      if (v) questions.push({ externalRef: q.external_ref!, type: v.type, body: v.body });
    }
    const chapter = {
      track: { slug: topic.trackSlug },
      course: { slug: topic.courseSlug },
      chapter: { slug: topic.chapterSlug },
      topics: [{ slug: topic.slug, questions }],
    } as unknown as ChapterFile;
    return { topicSlug: topic.slug, chapter };
  }

  private sidecar(topicSlug: string, chapter: ChapterFile, input: StudioAssetInput) {
    const doc = {
      handoffVersion: input.handoffVersion,
      trackSlug: chapter.track.slug,
      courseSlug: chapter.course.slug,
      chapterSlug: chapter.chapter.slug,
      assets: [{ ...input.asset, topicSlug }],
    };
    return checkSidecar(doc, 'studio', chapter);
  }

  /** POST /studio/topics/{id}/visuals/check: problems, and the exercise as learners would see it. */
  async check(topicId: string, input: StudioAssetInput): Promise<CheckResult> {
    const { topicSlug, chapter } = await this.context(topicId);
    const sidecar = this.sidecar(topicSlug, chapter, input);
    const a = sidecar.assets[0];
    const ok = !hasErrors(sidecar.issues) && !!a;
    if (!a || !ok) return { ok: false, issues: sidecar.issues, canonical: null, variants: [] };
    const canonical: Omit<CanonicalVisual, 'hash'> & { hash?: string } = { ...a };
    delete canonical.hash;
    return {
      ok,
      issues: sidecar.issues,
      canonical,
      variants: this.variants(a, input.variants ?? 1),
    };
  }

  private variants(a: CanonicalVisual, count: number): VariantView[] {
    const row: PreviewRow = {
      id: 'preview',
      external_ref: a.externalRef,
      component: a.component,
      mode: a.mode,
      prompt: a.prompt,
      config: a.config,
      expected_answer: a.expectedAnswer,
      bindings: a.bindings,
      response_spec: a.responseSpec,
      explore: a.explore,
    };
    const out: VariantView[] = [];
    if (!a.generator) {
      const exp = expectedFor({ component: a.component, config: a.config } as VisualAsset);
      const answer = a.expectedAnswer
        ? `${a.expectedAnswer.value}${a.expectedAnswer.unit ? ` ${a.expectedAnswer.unit}` : ''}`
        : exp
          ? `${exp.value.toString()}${exp.unit ? ` ${exp.unit}` : ''}`
          : null;
      out.push({
        seed: 'fixed',
        params: {},
        answer,
        views: Object.fromEntries(
          LOCALES.map((l) => [l, this.activities.previewView(row, l, null)]),
        ),
      });
      return out;
    }
    const body = generatorBody(a.generator, a.responseSpec);
    for (let i = 0; i < count; i += 1) {
      const seed = `v2-${i}`;
      const { params, answerKey } = drawInstance(body, seed);
      const instance = { id: 'preview', seed, params };
      out.push({
        seed,
        params,
        answer: answerKey.kind === 'choice' ? answerKey.correct.join(', ') : answerKey.value,
        views: Object.fromEntries(
          LOCALES.map((l) => [l, this.activities.previewView(row, l, instance)]),
        ),
      });
    }
    return out;
  }

  /** POST /studio/topics/{id}/visuals: save as a draft (or a new revision of a published one). */
  async save(actor: StudioActor, topicId: string, input: StudioAssetInput) {
    const { topicSlug, chapter } = await this.context(topicId);
    const sidecar = this.sidecar(topicSlug, chapter, input);
    if (hasErrors(sidecar.issues) || sidecar.assets.length !== 1) {
      throw new ProblemException(422, 'VISUAL_INVALID', 'This exercise has problems.', {
        errors: sidecar.issues.map((i) => ({
          field: i.pointer,
          message: `${i.code}: ${i.message}`,
        })),
      });
    }
    const plan = await planVisualImport(this.db, sidecar);
    if (hasErrors(plan.issues)) {
      throw new ProblemException(409, 'VISUAL_CONFLICT', 'This exercise cannot be saved now.', {
        errors: plan.issues.map((i) => ({ field: i.pointer, message: `${i.code}: ${i.message}` })),
      });
    }
    await applyVisualImport(this.db, this.audit, actor, sidecar, plan);
    const ref = sidecar.assets[0]!.externalRef;
    const rev = await this.db
      .selectFrom('visual_assets as a')
      .innerJoin('visual_asset_revisions as r', 'r.asset_id', 'a.id')
      .select(['r.id', 'r.revision_no', 'r.status'])
      .where('a.topic_id', '=', topicId)
      .where('a.external_ref', '=', ref)
      .orderBy('r.revision_no', 'desc')
      .limit(1)
      .executeTakeFirstOrThrow();
    return {
      action: plan.items[0]!.action,
      revisionId: rev.id,
      revisionNo: rev.revision_no,
      status: rev.status,
      warnings: sidecar.issues.filter((i) => i.severity === 'warning'),
    };
  }

  /** GET /studio/visual-revisions/{id}: the exercise as the editor shows it (sidecar shape). */
  async detail(revisionId: string) {
    const r = await this.db
      .selectFrom('visual_asset_revisions as r')
      .innerJoin('visual_assets as a', 'a.id', 'r.asset_id')
      .innerJoin('topics as p', 'p.id', 'a.topic_id')
      .select([
        'r.id',
        'r.revision_no',
        'r.status',
        'r.handoff_version',
        'r.component',
        'r.placement',
        'r.mode',
        'r.prompt',
        'r.config',
        'r.expected_answer',
        'r.bindings',
        'r.generator',
        'r.response_spec',
        'r.explore',
        'r.question_ref',
        'r.scene_start_second',
        'r.notes',
        'r.author_id',
        'a.external_ref',
        'a.topic_id',
        'p.slug as topic_slug',
      ])
      .where('r.id', '=', revisionId)
      .executeTakeFirst();
    if (!r) throw new ProblemException(404, 'ACTIVITY_NOT_FOUND', 'This exercise does not exist.');
    const gen = r.generator as { variables?: unknown; constraints?: unknown } | null;
    const asset: Record<string, unknown> = {
      externalRef: r.external_ref,
      placement: r.placement,
      mode: r.mode,
      prompt: r.prompt,
      component: r.component,
      config: r.config,
      ...(r.expected_answer ? { expectedAnswer: r.expected_answer } : {}),
      ...(r.question_ref ? { questionRef: r.question_ref } : {}),
      ...(r.scene_start_second !== null ? { sceneStartSecond: r.scene_start_second } : {}),
      ...(r.notes ? { notes: r.notes } : {}),
      ...(r.bindings ? { bindings: r.bindings } : {}),
      ...(gen ? { variables: gen.variables, constraints: gen.constraints } : {}),
      ...(r.response_spec ? { responseSpec: r.response_spec } : {}),
      ...(r.explore ? { explore: r.explore } : {}),
    };
    return {
      revisionId: r.id,
      topicId: r.topic_id,
      revisionNo: r.revision_no,
      status: r.status,
      handoffVersion: r.handoff_version,
      authorId: r.author_id,
      asset,
    };
  }

  private async find(revisionId: string) {
    const r = await this.db
      .selectFrom('visual_asset_revisions')
      .select(['id', 'status', 'author_id', 'asset_id'])
      .where('id', '=', revisionId)
      .executeTakeFirst();
    if (!r) throw new ProblemException(404, 'ACTIVITY_NOT_FOUND', 'This exercise does not exist.');
    return r;
  }

  private async move(
    actor: StudioActor,
    id: string,
    from: readonly string[],
    to: 'in_review' | 'approved' | 'changes_requested',
    action: string,
    metadata: Record<string, unknown> = {},
  ) {
    await this.db.transaction().execute(async (trx) => {
      const result = await trx
        .updateTable('visual_asset_revisions')
        .set({ status: to })
        .where('id', '=', id)
        .where('status', 'in', from as never)
        .executeTakeFirst();
      if (result.numUpdatedRows === 0n)
        throw new ProblemException(
          409,
          'VISUAL_STATE_CONFLICT',
          'This revision changed meanwhile.',
        );
      await this.audit.record(
        {
          action,
          actorId: actor.userId,
          actorRoles: actor.roles,
          targetType: 'visual_revision',
          targetId: id,
          metadata,
        },
        trx,
      );
    });
    return this.detail(id).then((d) => ({ revisionId: d.revisionId, status: d.status }));
  }

  /** POST /studio/visual-revisions/{id}/submit */
  async submit(actor: StudioActor, id: string) {
    const r = await this.find(id);
    if (r.status !== 'draft' && r.status !== 'changes_requested')
      throw wrongState(r.status, 'submitted');
    return this.move(actor, id, ['draft', 'changes_requested'], 'in_review', 'visual.submit');
  }

  /** POST /studio/visual-revisions/{id}/review. @throws ProblemException 403 FOUR_EYES for the author. */
  async review(
    actor: StudioActor,
    id: string,
    decision: 'approved' | 'changes_requested',
    comment?: string,
  ) {
    const r = await this.find(id);
    if (r.status !== 'in_review') throw wrongState(r.status, 'reviewed');
    const self = r.author_id === actor.userId;
    if (self && !(this.rules.adminSelfReview && actor.roles.includes('admin'))) {
      throw new ProblemException(403, 'FOUR_EYES', 'You cannot review an exercise you wrote.');
    }
    return this.move(actor, id, ['in_review'], decision, `visual.review_${decision}`, {
      selfReview: self,
      ...(comment ? { comment: comment.slice(0, 500) } : {}),
    });
  }
}
