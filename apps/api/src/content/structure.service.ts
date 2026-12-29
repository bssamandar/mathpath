/**
 * Catalogue structure in the studio: tracks, courses, chapters and topics
 * (docs/database-schema.md §3.4). What a topic teaches lives in versioned,
 * reviewed documents (StudioService); this service only builds the shelves.
 *
 * Who may do what (four-eyes, C-18):
 * - An author may create a course, a chapter or a topic. A new course and a
 *   new chapter start as drafts, and a topic shows nothing to learners until
 *   a version of it is published, so creating never changes what learners see.
 * - Publishing, archiving, renaming, reordering, making a topic free and
 *   anything about tracks need `content:publish` (reviewer or admin): each of
 *   these changes the live catalogue or what is behind the paywall.
 * Every change is written to the audit log.
 */
import { type CatalogueStatus, type Database, type LocalisedText, newId } from '@mathpath/db';
import type { Kysely, Transaction } from 'kysely';
import { z } from 'zod';
import type { AuditService } from '../audit/audit.service';
import { ProblemException } from '../common/problem';
import { localisedText } from './documents';
import type { StudioActor } from './studio.service';

/** A title must have the Uzbek text; other languages may follow later. */
const title = localisedText.refine((t) => Boolean(t['uz-Latn']?.trim()), {
  message: 'needs the Uzbek (uz-Latn) text',
});
const sort = z.number().int().min(0).max(32_767);
const slug = (max: number) =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^[a-z0-9-]{2,${max}}$`), `2–${max} of a–z, 0–9 and -`);
const status = z.enum(['draft', 'published', 'archived']);

export const trackInput = z.object({ slug: slug(40), title }).strict();
export const trackChange = z
  .object({ title: title.optional(), sort: sort.optional(), isActive: z.boolean().optional() })
  .strict();

export const courseInput = z
  .object({
    trackId: z.uuid(),
    slug: slug(60),
    grade: z.number().int().min(1).max(11).nullable().default(null),
    title,
    description: localisedText.default({}),
  })
  .strict();
export const courseChange = z
  .object({
    title: title.optional(),
    description: localisedText.optional(),
    grade: z.number().int().min(1).max(11).nullable().optional(),
    sort: sort.optional(),
    status: status.optional(),
  })
  .strict();

export const chapterInput = z.object({ courseId: z.uuid(), slug: slug(60), title }).strict();
export const chapterChange = z
  .object({ title: title.optional(), sort: sort.optional(), status: status.optional() })
  .strict();

export const topicInput = z.object({ chapterId: z.uuid(), slug: slug(60), title }).strict();
export const topicChange = z
  .object({ isFree: z.boolean().optional(), sort: sort.optional() })
  .strict();

export type TrackInput = z.infer<typeof trackInput>;
export type TrackChange = z.infer<typeof trackChange>;
export type CourseInput = z.infer<typeof courseInput>;
export type CourseChange = z.infer<typeof courseChange>;
export type ChapterInput = z.infer<typeof chapterInput>;
export type ChapterChange = z.infer<typeof chapterChange>;
export type TopicInput = z.infer<typeof topicInput>;
export type TopicChange = z.infer<typeof topicChange>;

/** `StudioNode` in docs/api/openapi.yaml: what the studio needs after a change. */
export interface StudioNode {
  id: string;
  slug: string;
}

type Level = 'track' | 'course' | 'chapter' | 'topic';

const notFound = (level: Level) =>
  new ProblemException(404, `${level.toUpperCase()}_NOT_FOUND`, `This ${level} does not exist.`);

const slugTaken = () =>
  new ProblemException(409, 'SLUG_TAKEN', 'This short name is already used here.', {
    errors: [{ field: 'slug', message: 'already used' }],
  });

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505';

const nothingToChange = () =>
  new ProblemException(422, 'VALIDATION_FAILED', 'Nothing to change.', {
    errors: [{ field: 'body', message: 'name at least one field' }],
  });

export class StructureService {
  constructor(
    private readonly db: Kysely<Database>,
    private readonly audit: AuditService,
  ) {}

  /** POST /studio/tracks */
  async createTrack(actor: StudioActor, input: TrackInput): Promise<StudioNode> {
    return this.create(actor, 'track', input.slug, {}, async (trx, id) => {
      const next = await this.nextSort(trx, 'tracks');
      await trx
        .insertInto('tracks')
        .values({ id, slug: input.slug, title: json(input.title), sort: next })
        .execute();
    });
  }

  /** PATCH /studio/tracks/{trackId} */
  async updateTrack(actor: StudioActor, trackId: string, change: TrackChange): Promise<StudioNode> {
    const set = {
      ...(change.title ? { title: json(change.title) } : {}),
      ...(change.sort !== undefined ? { sort: change.sort } : {}),
      ...(change.isActive !== undefined ? { is_active: change.isActive } : {}),
    };
    return this.update(actor, 'track', trackId, change, (trx) =>
      trx
        .updateTable('tracks')
        .set(set)
        .where('id', '=', trackId)
        .returning(['id', 'slug'])
        .executeTakeFirst(),
    );
  }

  /** POST /studio/courses: a draft course under an existing track. */
  async createCourse(actor: StudioActor, input: CourseInput): Promise<StudioNode> {
    return this.create(actor, 'course', input.slug, { trackId: input.trackId }, async (trx, id) => {
      await this.lockParent(trx, 'tracks', input.trackId, 'track');
      const next = await this.nextSort(trx, 'courses', 'track_id', input.trackId);
      await trx
        .insertInto('courses')
        .values({
          id,
          track_id: input.trackId,
          slug: input.slug,
          grade: input.grade,
          title: json(input.title),
          description: json(input.description),
          sort: next,
        })
        .execute();
    });
  }

  /** PATCH /studio/courses/{courseId} */
  async updateCourse(
    actor: StudioActor,
    courseId: string,
    change: CourseChange,
  ): Promise<StudioNode> {
    const set = {
      ...(change.title ? { title: json(change.title) } : {}),
      ...(change.description ? { description: json(change.description) } : {}),
      ...(change.grade !== undefined ? { grade: change.grade } : {}),
      ...(change.sort !== undefined ? { sort: change.sort } : {}),
      ...(change.status ? { status: change.status as CatalogueStatus } : {}),
    };
    return this.update(actor, 'course', courseId, change, (trx) =>
      trx
        .updateTable('courses')
        .set(set)
        .where('id', '=', courseId)
        .returning(['id', 'slug'])
        .executeTakeFirst(),
    );
  }

  /** POST /studio/chapters: a draft chapter under an existing course. */
  async createChapter(actor: StudioActor, input: ChapterInput): Promise<StudioNode> {
    return this.create(
      actor,
      'chapter',
      input.slug,
      { courseId: input.courseId },
      async (trx, id) => {
        await this.lockParent(trx, 'courses', input.courseId, 'course');
        const next = await this.nextSort(trx, 'chapters', 'course_id', input.courseId);
        await trx
          .insertInto('chapters')
          .values({
            id,
            course_id: input.courseId,
            slug: input.slug,
            title: json(input.title),
            sort: next,
          })
          .execute();
      },
    );
  }

  /** PATCH /studio/chapters/{chapterId} */
  async updateChapter(
    actor: StudioActor,
    chapterId: string,
    change: ChapterChange,
  ): Promise<StudioNode> {
    const set = {
      ...(change.title ? { title: json(change.title) } : {}),
      ...(change.sort !== undefined ? { sort: change.sort } : {}),
      ...(change.status ? { status: change.status as CatalogueStatus } : {}),
    };
    return this.update(actor, 'chapter', chapterId, change, (trx) =>
      trx
        .updateTable('chapters')
        .set(set)
        .where('id', '=', chapterId)
        .returning(['id', 'slug'])
        .executeTakeFirst(),
    );
  }

  /**
   * POST /studio/topics: the topic and its first draft, titled, so the author
   * goes straight to the editor. Learners see it once that draft is published.
   */
  async createTopic(
    actor: StudioActor,
    input: TopicInput,
    firstDraft: (
      trx: Transaction<Database>,
      topicId: string,
      title: LocalisedText,
    ) => Promise<string>,
  ): Promise<StudioNode & { versionId: string }> {
    let versionId = '';
    const node = await this.create(
      actor,
      'topic',
      input.slug,
      { chapterId: input.chapterId },
      async (trx, id) => {
        await this.lockParent(trx, 'chapters', input.chapterId, 'chapter');
        const next = await this.nextSort(trx, 'topics', 'chapter_id', input.chapterId);
        await trx
          .insertInto('topics')
          .values({ id, chapter_id: input.chapterId, slug: input.slug, sort: next })
          .execute();
        versionId = await firstDraft(trx, id, input.title);
      },
    );
    return { ...node, versionId };
  }

  /** PATCH /studio/topics/{topicId}: free or paid, and position in the chapter. */
  async updateTopic(actor: StudioActor, topicId: string, change: TopicChange): Promise<StudioNode> {
    const set = {
      ...(change.isFree !== undefined ? { is_free: change.isFree } : {}),
      ...(change.sort !== undefined ? { sort: change.sort } : {}),
    };
    return this.update(actor, 'topic', topicId, change, (trx) =>
      trx
        .updateTable('topics')
        .set({ ...set, updated_at: new Date() })
        .where('id', '=', topicId)
        .returning(['id', 'slug'])
        .executeTakeFirst(),
    );
  }

  private async create(
    actor: StudioActor,
    level: Level,
    slugValue: string,
    parent: Record<string, string>,
    insert: (trx: Transaction<Database>, id: string) => Promise<void>,
  ): Promise<StudioNode> {
    const id = newId();
    try {
      await this.db.transaction().execute(async (trx) => {
        await insert(trx, id);
        await this.audit.record(
          {
            action: `content.${level}_create`,
            actorId: actor.userId,
            actorRoles: actor.roles,
            targetType: level,
            targetId: id,
            metadata: { slug: slugValue, ...parent },
          },
          trx,
        );
      });
    } catch (error) {
      throw isUniqueViolation(error) ? slugTaken() : error;
    }
    return { id, slug: slugValue };
  }

  private async update(
    actor: StudioActor,
    level: Level,
    id: string,
    change: Record<string, unknown>,
    write: (trx: Transaction<Database>) => Promise<StudioNode | undefined>,
  ): Promise<StudioNode> {
    const fields = Object.keys(change).filter((k) => change[k] !== undefined);
    if (fields.length === 0) throw nothingToChange();
    return this.db.transaction().execute(async (trx) => {
      const row = await write(trx);
      if (!row) throw notFound(level);
      await this.audit.record(
        {
          action: `content.${level}_update`,
          actorId: actor.userId,
          actorRoles: actor.roles,
          targetType: level,
          targetId: id,
          // Field names and the new status only; titles are content, not audit data.
          metadata: {
            fields,
            ...('status' in change && change.status ? { status: change.status } : {}),
          },
        },
        trx,
      );
      return { id: row.id, slug: row.slug };
    });
  }

  /** The parent must exist; locking it keeps two inserts from taking the same sort. */
  private async lockParent(
    trx: Transaction<Database>,
    table: 'tracks' | 'courses' | 'chapters',
    id: string,
    level: Level,
  ): Promise<void> {
    const row = await trx
      .selectFrom(table)
      .select('id')
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw notFound(level);
  }

  /** New items go to the end of their parent's list. */
  private async nextSort(
    trx: Transaction<Database>,
    table: 'tracks' | 'courses' | 'chapters' | 'topics',
    parentColumn?: 'track_id' | 'course_id' | 'chapter_id',
    parentId?: string,
  ): Promise<number> {
    let query = trx.selectFrom(table).select((eb) => eb.fn.max<number | null>('sort').as('max'));
    if (parentColumn && parentId)
      query = query.where(parentColumn as never, '=', parentId as never);
    const row = await query.executeTakeFirst();
    return Math.min((row?.max ?? -1) + 1, 32_767);
  }
}

/** jsonb values go in as text, as in StudioService. */
const json = (value: LocalisedText): string => JSON.stringify(value);
