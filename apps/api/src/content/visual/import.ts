/**
 * Putting checked visuals into the database as drafts.
 *
 * `planVisualImport` only reads: it says what each asset would do. `applyVisualImport`
 * writes all of them in one transaction, so a chapter's visuals go in
 * completely or not at all. Nothing is published and nothing is deleted;
 * a published revision is never touched (a change becomes a new revision).
 */
import { type Database, newId } from '@mathpath/db';
import type { Kysely, Transaction } from 'kysely';
import type { AuditService } from '../../audit/audit.service';
import type { StudioActor } from '../studio.service';
import type { CanonicalVisual, Issue, SidecarCheck } from './check';

export type VisualAction =
  | 'create'
  | 'noop'
  | 'update_draft'
  | 'new_revision'
  | 'conflict'
  | 'blocked';

export interface PlannedVisual {
  externalRef: string;
  topicSlug: string;
  component: string;
  action: VisualAction;
  reason?: string;
  revisionNo?: number;
}

export interface VisualPlan {
  items: PlannedVisual[];
  issues: Issue[];
  courseId: string | null;
}

interface Resolved {
  courseId: string;
  topics: Map<string, string>;
}

async function resolve(
  db: Kysely<Database>,
  h: NonNullable<SidecarCheck['header']>,
): Promise<Resolved | null> {
  const course = await db
    .selectFrom('courses as c')
    .innerJoin('tracks as t', 't.id', 'c.track_id')
    .select('c.id')
    .where('t.slug', '=', h.trackSlug)
    .where('c.slug', '=', h.courseSlug)
    .executeTakeFirst();
  if (!course) return null;
  const rows = await db
    .selectFrom('topics as p')
    .innerJoin('chapters as ch', 'ch.id', 'p.chapter_id')
    .select(['p.id', 'p.slug'])
    .where('ch.course_id', '=', course.id)
    .where('ch.slug', '=', h.chapterSlug)
    .execute();
  return { courseId: course.id, topics: new Map(rows.map((r) => [r.slug, r.id])) };
}

export async function planVisualImport(
  db: Kysely<Database>,
  check: SidecarCheck,
  /** Topic slugs a chapter file in the same run will create (a dry run or the pre-write plan). */
  willExist: ReadonlySet<string> = new Set(),
): Promise<VisualPlan> {
  const issues: Issue[] = [];
  if (!check.header) return { items: [], issues, courseId: null };
  const resolved = await resolve(db, check.header);
  const items: PlannedVisual[] = [];
  const pointerOf = (ref: string) =>
    `/assets/${check.assets.findIndex((a) => a.externalRef === ref)}`;
  const fail = (a: CanonicalVisual, code: string, message: string) => {
    issues.push({
      severity: 'error',
      file: check.file,
      pointer: pointerOf(a.externalRef),
      code,
      message,
      externalRef: a.externalRef,
      topicSlug: a.topicSlug,
    });
    items.push({
      externalRef: a.externalRef,
      topicSlug: a.topicSlug,
      component: a.component,
      action: 'blocked',
      reason: message,
    });
  };
  if (!resolved && willExist.size > 0) {
    for (const a of check.assets) {
      if (willExist.has(a.topicSlug))
        items.push({
          externalRef: a.externalRef,
          topicSlug: a.topicSlug,
          component: a.component,
          action: 'create',
        });
      else
        fail(
          a,
          'TOPIC_NOT_IN_DATABASE',
          `topic "${a.topicSlug}" is in neither the database nor the chapter file`,
        );
    }
    return { items, issues, courseId: null };
  }
  if (!resolved) {
    for (const a of check.assets)
      fail(
        a,
        'COURSE_NOT_FOUND',
        `no course ${check.header.trackSlug}/${check.header.courseSlug} in the database (import the chapter file first)`,
      );
    return { items, issues, courseId: null };
  }
  for (const a of check.assets) {
    const topicId = resolved.topics.get(a.topicSlug);
    if (!topicId && willExist.has(a.topicSlug)) {
      items.push({
        externalRef: a.externalRef,
        topicSlug: a.topicSlug,
        component: a.component,
        action: 'create',
      });
      continue;
    }
    if (!topicId) {
      fail(
        a,
        'TOPIC_NOT_IN_DATABASE',
        `topic "${a.topicSlug}" is not in chapter "${check.header.chapterSlug}" yet (import the chapter file first)`,
      );
      continue;
    }
    const existing = await db
      .selectFrom('visual_assets')
      .select(['id', 'topic_id'])
      .where('course_id', '=', resolved.courseId)
      .where('external_ref', '=', a.externalRef)
      .executeTakeFirst();
    const base = { externalRef: a.externalRef, topicSlug: a.topicSlug, component: a.component };
    if (!existing) {
      items.push({ ...base, action: 'create' });
      continue;
    }
    if (existing.topic_id !== topicId) {
      fail(a, 'ASSET_IN_OTHER_TOPIC', 'this externalRef already belongs to another topic');
      continue;
    }
    const latest = await db
      .selectFrom('visual_asset_revisions')
      .select(['revision_no', 'status', 'content_hash'])
      .where('asset_id', '=', existing.id)
      .orderBy('revision_no', 'desc')
      .executeTakeFirstOrThrow();
    if (latest.content_hash === a.hash)
      items.push({ ...base, action: 'noop', revisionNo: latest.revision_no });
    else if (latest.status === 'draft' || latest.status === 'changes_requested')
      items.push({ ...base, action: 'update_draft', revisionNo: latest.revision_no });
    else if (latest.status === 'published' || latest.status === 'archived')
      items.push({ ...base, action: 'new_revision', revisionNo: latest.revision_no + 1 });
    else {
      const reason = `revision ${latest.revision_no} is ${latest.status}; finish or withdraw it first`;
      issues.push({
        severity: 'error',
        file: check.file,
        pointer: pointerOf(a.externalRef),
        code: 'REVISION_IN_REVIEW',
        message: reason,
        externalRef: a.externalRef,
        topicSlug: a.topicSlug,
      });
      items.push({ ...base, action: 'conflict', reason, revisionNo: latest.revision_no });
    }
  }
  return { items, issues, courseId: resolved.courseId };
}

/** Writes a plan with no blocked or conflicting item; returns what was done. */
export async function applyVisualImport(
  db: Kysely<Database>,
  audit: AuditService,
  actor: StudioActor,
  check: SidecarCheck,
  plan: VisualPlan,
): Promise<PlannedVisual[]> {
  if (plan.issues.some((i) => i.severity === 'error') || !plan.courseId || !check.header)
    throw new Error('the plan has errors: nothing was written');
  const resolved = (await resolve(db, check.header))!;
  const byRef = new Map(check.assets.map((a) => [a.externalRef, a]));
  await db.transaction().execute(async (trx) => {
    for (const item of plan.items) {
      if (item.action === 'noop') continue;
      const a = byRef.get(item.externalRef)!;
      const topicId = resolved.topics.get(a.topicSlug)!;
      let assetId: string;
      let revisionNo = 1;
      if (item.action === 'create') {
        assetId = newId();
        await trx
          .insertInto('visual_assets')
          .values({
            id: assetId,
            course_id: plan.courseId!,
            topic_id: topicId,
            external_ref: a.externalRef,
            created_by: actor.userId,
          })
          .execute();
      } else {
        const row = await trx
          .selectFrom('visual_assets')
          .select('id')
          .where('course_id', '=', plan.courseId!)
          .where('external_ref', '=', a.externalRef)
          .forUpdate()
          .executeTakeFirstOrThrow();
        assetId = row.id;
        revisionNo = item.revisionNo!;
      }
      const values = columns(a, actor.userId);
      if (item.action === 'update_draft') {
        await trx
          .updateTable('visual_asset_revisions')
          .set({ ...values, status: 'draft' })
          .where('asset_id', '=', assetId)
          .where('revision_no', '=', revisionNo)
          .execute();
      } else {
        await trx
          .insertInto('visual_asset_revisions')
          .values({ id: newId(), asset_id: assetId, revision_no: revisionNo, ...values })
          .execute();
      }
      await record(trx, audit, actor, assetId, item.action, revisionNo);
    }
  });
  return plan.items;
}

function columns(a: CanonicalVisual, authorId: string) {
  return {
    handoff_version: a.handoffVersion,
    component: a.component,
    placement: a.placement,
    mode: a.mode,
    prompt: JSON.stringify(a.prompt),
    config: JSON.stringify(a.config),
    expected_answer: a.expectedAnswer ? JSON.stringify(a.expectedAnswer) : null,
    bindings: a.bindings ? JSON.stringify(a.bindings) : null,
    generator: a.generator ? JSON.stringify(a.generator) : null,
    response_spec: a.responseSpec ? JSON.stringify(a.responseSpec) : null,
    explore: a.explore ? JSON.stringify(a.explore) : null,
    question_ref: a.questionRef,
    scene_start_second: a.sceneStartSecond,
    notes: a.notes,
    content_hash: a.hash,
    author_id: authorId,
  };
}

async function record(
  trx: Transaction<Database>,
  audit: AuditService,
  actor: StudioActor,
  assetId: string,
  action: VisualAction,
  revisionNo: number,
) {
  await audit.record(
    {
      action: 'visual.import',
      actorId: actor.userId,
      actorRoles: actor.roles,
      targetType: 'visual_asset',
      targetId: assetId,
      metadata: { result: action, revisionNo },
    },
    trx,
  );
}
