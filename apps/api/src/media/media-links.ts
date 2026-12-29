/**
 * Links between media and what it illustrates (docs/guides/content-import.md,
 * "Media"): a topic, a question template, or a moment of a video. A picture
 * always carries alternative text in both content languages.
 */
import type { AppConfig } from '@mathpath/config';
import { type Database, newId, type Role } from '@mathpath/db';
import type { ObjectStore } from '@mathpath/media';
import type { Kysely } from 'kysely';
import { z } from 'zod';
import type { AuditService } from '../audit/audit.service';
import { ProblemException } from '../common/problem';
import type { Entitlements } from '../content/catalogue.service';

const text = z.string().min(3).max(300);
export const altText = z.strictObject({ 'uz-Latn': text, ru: text });
const target = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('topic'), topicId: z.uuid() }),
  z.strictObject({ type: z.literal('question'), questionTemplateId: z.uuid() }),
  z.strictObject({
    type: z.literal('video_scene'),
    videoId: z.uuid(),
    sceneStartSecond: z.number().int().min(0).max(36_000),
  }),
]);
export const linkInput = z.object({
  target,
  alt: altText,
  caption: altText.partial().optional(),
});
export type LinkInput = z.infer<typeof linkInput>;

export interface LinkActor {
  userId: string;
  roles: readonly Role[];
}

export interface MediaLinkView {
  id: string;
  mediaId: string;
  targetType: 'topic' | 'question' | 'video_scene';
  topicId: string | null;
  questionTemplateId: string | null;
  videoId: string | null;
  sceneStartSecond: number | null;
  alt: Record<string, string>;
  caption: Record<string, string> | null;
}

const invalid = (field: string, message: string) =>
  new ProblemException(422, 'VALIDATION_FAILED', 'The link is not valid.', {
    errors: [{ field, message }],
  });

export class MediaLinksService {
  constructor(
    private readonly db: Kysely<Database>,
    private readonly store: ObjectStore,
    private readonly entitlements: Entitlements,
    private readonly audit: AuditService,
    private readonly rules: AppConfig['content'],
  ) {}

  /** @throws ProblemException 404 for an unknown media or target, 422 for a link that makes no sense. */
  async create(actor: LinkActor, mediaId: string, input: LinkInput): Promise<MediaLinkView> {
    const media = await this.db
      .selectFrom('media_assets')
      .select(['id', 'kind', 'status'])
      .where('id', '=', mediaId)
      .executeTakeFirst();
    if (!media) throw new ProblemException(404, 'MEDIA_NOT_FOUND', 'This media does not exist.');
    if (media.kind === 'subtitle') throw invalid('mediaId', 'Subtitles belong to their video.');
    if (media.status !== 'ready') throw invalid('mediaId', 'Only ready media can be linked.');
    const t = input.target;
    if (media.kind === 'video' && t.type !== 'topic')
      throw invalid('target', 'A video can be linked to a topic.');
    if (t.type === 'topic') await this.must('topics', t.topicId, 'topic');
    if (t.type === 'question')
      await this.must('question_templates', t.questionTemplateId, 'question');
    if (t.type === 'video_scene') {
      const video = await this.db
        .selectFrom('media_assets')
        .select(['kind', 'duration_s'])
        .where('id', '=', t.videoId)
        .executeTakeFirst();
      if (video?.kind !== 'video') throw invalid('target.videoId', 'No such video.');
      if (video.duration_s !== null && t.sceneStartSecond >= video.duration_s)
        throw invalid('target.sceneStartSecond', `The video is ${video.duration_s} seconds long.`);
    }
    const id = newId();
    try {
      await this.db.transaction().execute(async (trx) => {
        await trx
          .insertInto('media_links')
          .values({
            id,
            media_id: mediaId,
            target_type: t.type,
            topic_id: t.type === 'topic' ? t.topicId : null,
            question_template_id: t.type === 'question' ? t.questionTemplateId : null,
            video_id: t.type === 'video_scene' ? t.videoId : null,
            scene_start_second: t.type === 'video_scene' ? t.sceneStartSecond : null,
            alt: JSON.stringify(input.alt),
            caption: input.caption ? JSON.stringify(input.caption) : null,
            created_by: actor.userId,
          })
          .execute();
        await this.audit.record(
          {
            action: 'media.link_create',
            actorId: actor.userId,
            actorRoles: actor.roles,
            targetType: 'media_asset',
            targetId: mediaId,
            metadata: { link: id, target: t.type },
          },
          trx,
        );
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505')
        throw new ProblemException(409, 'MEDIA_LINK_EXISTS', 'This media is already linked there.');
      throw error;
    }
    return (await this.list(mediaId)).find((l) => l.id === id)!;
  }

  async list(mediaId: string): Promise<MediaLinkView[]> {
    const rows = await this.db
      .selectFrom('media_links')
      .selectAll()
      .where('media_id', '=', mediaId)
      .orderBy('created_at')
      .execute();
    return rows.map((r) => ({
      id: r.id,
      mediaId: r.media_id,
      targetType: r.target_type,
      topicId: r.topic_id,
      questionTemplateId: r.question_template_id,
      videoId: r.video_id,
      sceneStartSecond: r.scene_start_second,
      alt: r.alt,
      caption: r.caption,
    }));
  }

  async remove(actor: LinkActor, linkId: string): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const gone = await trx
        .deleteFrom('media_links')
        .where('id', '=', linkId)
        .returning(['media_id'])
        .executeTakeFirst();
      if (!gone)
        throw new ProblemException(404, 'MEDIA_LINK_NOT_FOUND', 'This link does not exist.');
      await this.audit.record(
        {
          action: 'media.link_delete',
          actorId: actor.userId,
          actorRoles: actor.roles,
          targetType: 'media_asset',
          targetId: gone.media_id,
          metadata: { link: linkId },
        },
        trx,
      );
    });
  }

  /**
   * What a learner sees with a topic: pictures linked to the topic, to its
   * question templates and to scenes of its videos, each with alt text in the
   * learner's language and a short-lived download URL. Needs access to the topic.
   */
  async forTopic(userId: string, topicId: string, locale: string) {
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
      .selectFrom('media_links as l')
      .innerJoin('media_assets as m', 'm.id', 'l.media_id')
      .leftJoin('question_templates as q', 'q.id', 'l.question_template_id')
      .select([
        'l.id',
        'l.target_type',
        'l.question_template_id',
        'l.video_id',
        'l.scene_start_second',
        'l.alt',
        'l.caption',
        'm.id as media_id',
        'm.kind',
        'm.content_type',
        'm.source_key',
        'q.external_ref as question_ref',
      ])
      .where('m.status', '=', 'ready')
      .where((eb) =>
        eb.or([
          eb('l.topic_id', '=', topicId),
          eb('q.topic_id', '=', topicId),
          eb(
            'l.video_id',
            'in',
            eb
              .selectFrom('media_links as v')
              .select('v.media_id')
              .where('v.topic_id', '=', topicId),
          ),
        ]),
      )
      .orderBy('l.created_at')
      .execute();
    const pick = (t: Record<string, string> | null) =>
      t ? (t[locale] ?? t[this.rules.defaultLocale] ?? Object.values(t)[0] ?? null) : null;
    const items = [];
    for (const r of rows) {
      items.push({
        id: r.id,
        mediaId: r.media_id,
        kind: r.kind,
        contentType: r.content_type,
        targetType: r.target_type,
        questionRef: r.question_ref,
        videoId: r.video_id,
        sceneStartSecond: r.scene_start_second,
        alt: pick(r.alt),
        caption: pick(r.caption),
        // Videos play through the protected playback endpoint, never a direct URL.
        url:
          r.kind === 'image'
            ? await this.store.presignDownload(r.source_key, this.rules.media.segmentUrlTtlSeconds)
            : null,
      });
    }
    return items;
  }

  private async must(table: 'topics' | 'question_templates', id: string, field: string) {
    const row = await this.db
      .selectFrom(table)
      .select('id')
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) throw new ProblemException(404, 'LINK_TARGET_NOT_FOUND', `No such ${field}.`);
  }
}
