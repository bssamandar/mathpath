/**
 * Putting checked media into storage and the database (repeatable).
 *
 * `planMediaImport` only reads. `applyMediaImport` stores each new file, then
 * writes its row and links. The same `assetRef` with the same bytes is a no-op
 * (missing links are added); the same `assetRef` with other bytes is a
 * conflict: nothing is overwritten behind the author's back. Pictures become
 * `ready`; a video becomes `uploaded` and the worker transcodes it as usual.
 */
import { type Database, newId } from '@mathpath/db';
import { mediaKeys, type ObjectStore } from '@mathpath/media';
import type { Kysely } from 'kysely';
import type { AuditService } from '../../audit/audit.service';
import type { StudioActor } from '../studio.service';
import type { CheckedMedia, MediaCheck, MediaIssue } from './assets-index';

export type MediaAction = 'create' | 'noop' | 'add_links' | 'conflict' | 'blocked';

export interface PlannedMedia {
  assetRef: string;
  fileName: string;
  contentType: string;
  action: MediaAction;
  reason?: string;
  links: number;
}

export interface MediaPlan {
  items: PlannedMedia[];
  issues: MediaIssue[];
}

interface Context {
  topics: Map<string, string>;
  questions: Map<string, string>;
}

async function resolve(
  db: Kysely<Database>,
  h: NonNullable<MediaCheck['header']>,
): Promise<Context | null> {
  const course = await db
    .selectFrom('courses as c')
    .innerJoin('tracks as t', 't.id', 'c.track_id')
    .select('c.id')
    .where('t.slug', '=', h.trackSlug)
    .where('c.slug', '=', h.courseSlug)
    .executeTakeFirst();
  if (!course) return null;
  const topics = await db
    .selectFrom('topics as p')
    .innerJoin('chapters as ch', 'ch.id', 'p.chapter_id')
    .select(['p.id', 'p.slug'])
    .where('ch.course_id', '=', course.id)
    .where('ch.slug', '=', h.chapterSlug)
    .execute();
  const ids = topics.map((t) => t.id);
  const questions = ids.length
    ? await db
        .selectFrom('question_templates')
        .select(['id', 'external_ref'])
        .where('topic_id', 'in', ids)
        .where('external_ref', 'is not', null)
        .execute()
    : [];
  return {
    topics: new Map(topics.map((t) => [t.slug, t.id])),
    questions: new Map(questions.map((q) => [q.external_ref!, q.id])),
  };
}

export async function planMediaImport(
  db: Kysely<Database>,
  check: MediaCheck,
  /** Topic slugs a chapter file in the same run will create. */
  willExist: ReadonlySet<string> = new Set(),
): Promise<MediaPlan> {
  const issues: MediaIssue[] = [];
  const items: PlannedMedia[] = [];
  if (!check.header) return { items, issues };
  const ctx = await resolve(db, check.header);
  const existing = new Map(
    (
      await db
        .selectFrom('media_assets')
        .select(['id', 'external_ref', 'sha256'])
        .where('external_ref', 'in', check.assets.map((a) => a.assetRef).concat('-'))
        .execute()
    ).map((r) => [r.external_ref!, r]),
  );
  for (const a of check.assets) {
    const at = `/assets/${check.assets.indexOf(a)}`;
    const block = (code: string, message: string) => {
      issues.push({ severity: 'error', pointer: at, code, message, assetRef: a.assetRef });
      items.push({
        assetRef: a.assetRef,
        fileName: a.fileName,
        contentType: a.contentType,
        action: 'blocked',
        reason: message,
        links: a.links.length,
      });
    };
    let blocked = false;
    for (const l of a.links) {
      if (l.type === 'topic' && !ctx?.topics.has(l.topicSlug) && !willExist.has(l.topicSlug)) {
        block('TOPIC_NOT_IN_DATABASE', `topic "${l.topicSlug}" is not in the database yet`);
        blocked = true;
        break;
      }
      if (l.type === 'question' && !ctx?.questions.has(l.questionRef) && willExist.size === 0) {
        block('QUESTION_NOT_IN_DATABASE', `question "${l.questionRef}" is not in the database yet`);
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    const row = existing.get(a.assetRef);
    const base = {
      assetRef: a.assetRef,
      fileName: a.fileName,
      contentType: a.contentType,
      links: a.links.length,
    };
    if (!row) items.push({ ...base, action: 'create' });
    else if (row.sha256 !== a.sha256)
      block(
        'MEDIA_CONFLICT',
        'this assetRef is already imported with other bytes; use a new assetRef for a changed file',
      );
    else {
      // Re-importing the same file: nothing to do when every link is already there.
      let missing = false;
      for (const l of a.links) {
        const topicId = l.type === 'topic' ? ctx?.topics.get(l.topicSlug) : null;
        const questionId = l.type === 'question' ? ctx?.questions.get(l.questionRef) : null;
        const videoId = l.type === 'video_scene' ? existing.get(l.videoAssetRef)?.id : null;
        if (topicId === undefined || questionId === undefined || videoId === undefined) {
          missing = true;
          break;
        }
        const sceneSecond = l.type === 'video_scene' ? l.sceneStartSecond : null;
        const found = await db
          .selectFrom('media_links')
          .select('id')
          .where('media_id', '=', row.id)
          .where('target_type', '=', l.type)
          .where((eb) => (topicId ? eb('topic_id', '=', topicId) : eb('topic_id', 'is', null)))
          .where((eb) =>
            questionId
              ? eb('question_template_id', '=', questionId)
              : eb('question_template_id', 'is', null),
          )
          .where((eb) => (videoId ? eb('video_id', '=', videoId) : eb('video_id', 'is', null)))
          .where((eb) =>
            sceneSecond !== null
              ? eb('scene_start_second', '=', sceneSecond)
              : eb('scene_start_second', 'is', null),
          )
          .executeTakeFirst();
        if (!found) {
          missing = true;
          break;
        }
      }
      items.push({ ...base, action: missing ? 'add_links' : 'noop' });
    }
  }
  return { items, issues };
}

const kindOf = (a: CheckedMedia) =>
  a.contentType === 'video/mp4' ? ('video' as const) : ('image' as const);

/** Writes what the plan allows. Run it only when the plan has no errors. */
export async function applyMediaImport(
  db: Kysely<Database>,
  store: ObjectStore,
  audit: AuditService,
  actor: StudioActor,
  check: MediaCheck,
): Promise<{ created: string[]; linked: number; unchanged: string[] }> {
  const ctx = await resolve(db, check.header!);
  if (!ctx) throw new Error('the course is not in the database');
  const ids = new Map<string, string>();
  const created: string[] = [];
  const unchanged: string[] = [];
  let linked = 0;

  for (const a of check.assets) {
    const found = await db
      .selectFrom('media_assets')
      .select(['id', 'sha256'])
      .where('external_ref', '=', a.assetRef)
      .executeTakeFirst();
    if (found) {
      if (found.sha256 !== a.sha256) throw new Error(`${a.assetRef} changed since the plan`);
      ids.set(a.assetRef, found.id);
      continue;
    }
    const id = newId();
    const key = mediaKeys.source(id);
    await store.write(key, a.bytes, a.contentType);
    await db.transaction().execute(async (trx) => {
      await trx
        .insertInto('media_assets')
        .values({
          id,
          kind: kindOf(a),
          locale: null,
          parent_id: null,
          content_type: a.contentType,
          size_bytes: a.bytes.length,
          source_key: key,
          status: kindOf(a) === 'video' ? 'uploaded' : 'ready',
          external_ref: a.assetRef,
          sha256: a.sha256,
          uploaded_by: actor.userId,
        })
        .execute();
      await audit.record(
        {
          action: 'media.import',
          actorId: actor.userId,
          actorRoles: actor.roles,
          targetType: 'media_asset',
          targetId: id,
          metadata: { assetRef: a.assetRef, contentType: a.contentType, sizeBytes: a.bytes.length },
        },
        trx,
      );
    });
    ids.set(a.assetRef, id);
    created.push(a.assetRef);
  }

  for (const a of check.assets) {
    const mediaId = ids.get(a.assetRef)!;
    let added = 0;
    for (const l of a.links) {
      const topicId = l.type === 'topic' ? ctx.topics.get(l.topicSlug) : null;
      const questionId = l.type === 'question' ? ctx.questions.get(l.questionRef) : null;
      const videoId = l.type === 'video_scene' ? ids.get(l.videoAssetRef) : null;
      const sceneSecond = l.type === 'video_scene' ? l.sceneStartSecond : null;
      const exists = await db
        .selectFrom('media_links')
        .select('id')
        .where('media_id', '=', mediaId)
        .where('target_type', '=', l.type)
        .where((eb) => (topicId ? eb('topic_id', '=', topicId) : eb('topic_id', 'is', null)))
        .where((eb) =>
          questionId
            ? eb('question_template_id', '=', questionId)
            : eb('question_template_id', 'is', null),
        )
        .where((eb) => (videoId ? eb('video_id', '=', videoId) : eb('video_id', 'is', null)))
        .where((eb) =>
          sceneSecond !== null
            ? eb('scene_start_second', '=', sceneSecond)
            : eb('scene_start_second', 'is', null),
        )
        .executeTakeFirst();
      if (exists) continue;
      await db.transaction().execute(async (trx) => {
        const linkId = newId();
        await trx
          .insertInto('media_links')
          .values({
            id: linkId,
            media_id: mediaId,
            target_type: l.type,
            topic_id: topicId ?? null,
            question_template_id: questionId ?? null,
            video_id: videoId ?? null,
            scene_start_second: sceneSecond,
            alt: JSON.stringify(a.alt),
            caption: a.caption ? JSON.stringify(a.caption) : null,
            created_by: actor.userId,
          })
          .execute();
        await audit.record(
          {
            action: 'media.link_create',
            actorId: actor.userId,
            actorRoles: actor.roles,
            targetType: 'media_asset',
            targetId: mediaId,
            metadata: { link: linkId, target: l.type, via: 'import' },
          },
          trx,
        );
      });
      added++;
    }
    linked += added;
    if (added === 0 && !created.includes(a.assetRef)) unchanged.push(a.assetRef);
  }
  return { created, linked, unchanged };
}
