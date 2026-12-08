/**
 * News and announcements (home page). Everyone reads the published posts;
 * `content:publish` staff write them in the studio. Texts are plain text per
 * language (rendered as text, never as markup: C-13). Every change is audited.
 */
import { type Database, type LocalisedText, type NewsStatus, newId } from '@mathpath/db';
import type { Kysely } from 'kysely';
import { z } from 'zod';
import type { AuditService } from '../audit/audit.service';
import { ProblemException } from '../common/problem';
import { pickText } from '../content/documents';
import type { StudioActor } from '../content/studio.service';

const LOCALES = ['uz-Latn', 'ru', 'en'] as const;
const text = (max: number) => z.partialRecord(z.enum(LOCALES), z.string().trim().max(max));
const hasUzbek = (t: LocalisedText) => Boolean(t['uz-Latn']?.trim());

export const newsInput = z
  .object({
    title: text(200).refine(hasUzbek, 'needs the Uzbek (uz-Latn) text'),
    body: text(4000).default({}),
    pinned: z.boolean().default(false),
  })
  .strict();
export const newsChange = z
  .object({
    title: text(200).refine(hasUzbek, 'needs the Uzbek (uz-Latn) text').optional(),
    body: text(4000).optional(),
    pinned: z.boolean().optional(),
    status: z.enum(['draft', 'published', 'archived']).optional(),
  })
  .strict()
  .refine((c) => Object.keys(c).length > 0, { message: 'name at least one field' });
export type NewsInput = z.infer<typeof newsInput>;
export type NewsChange = z.infer<typeof newsChange>;

/** What the home page shows. */
export interface PublicNews {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  publishedAt: string;
}

/** What the studio edits. */
export interface StudioNews {
  id: string;
  title: LocalisedText;
  body: LocalisedText;
  status: NewsStatus;
  pinned: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

const notFound = () => new ProblemException(404, 'NEWS_NOT_FOUND', 'This post does not exist.');

/** The home page shows this many posts; older ones stay in the studio. */
const HOME_LIMIT = 20;

export class NewsService {
  constructor(
    private readonly db: Kysely<Database>,
    private readonly audit: AuditService,
    private readonly defaultLocale: string,
  ) {}

  /** GET /news: published posts, pinned first, then newest first. */
  async published(locale: string): Promise<PublicNews[]> {
    const rows = await this.db
      .selectFrom('news_posts')
      .select(['id', 'title', 'body', 'pinned', 'published_at'])
      .where('status', '=', 'published')
      .orderBy('pinned', 'desc')
      .orderBy('published_at', 'desc')
      .orderBy('id')
      .limit(HOME_LIMIT)
      .execute();
    return rows.map((r) => ({
      id: r.id,
      title: pickText(r.title, locale, this.defaultLocale),
      body: pickText(r.body, locale, this.defaultLocale),
      pinned: r.pinned,
      publishedAt: r.published_at!.toISOString(),
    }));
  }

  /** GET /studio/news: every post, newest change first. */
  async list(): Promise<StudioNews[]> {
    const rows = await this.db
      .selectFrom('news_posts')
      .selectAll()
      .orderBy('updated_at', 'desc')
      .orderBy('id')
      .limit(200)
      .execute();
    return rows.map(view);
  }

  async create(actor: StudioActor, input: NewsInput): Promise<StudioNews> {
    const id = newId();
    await this.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('news_posts')
        .values({
          id,
          title: JSON.stringify(input.title),
          body: JSON.stringify(input.body),
          pinned: input.pinned,
          author_id: actor.userId,
        })
        .execute();
      await this.audit.record(
        {
          action: 'news.create',
          actorId: actor.userId,
          actorRoles: actor.roles,
          targetType: 'news_post',
          targetId: id,
        },
        trx,
      );
    });
    return this.get(id);
  }

  async update(actor: StudioActor, id: string, change: NewsChange): Promise<StudioNews> {
    await this.db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom('news_posts')
        .select(['status', 'published_at'])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw notFound();
      await trx
        .updateTable('news_posts')
        .set({
          ...(change.title && { title: JSON.stringify(change.title) }),
          ...(change.body && { body: JSON.stringify(change.body) }),
          ...(change.pinned !== undefined && { pinned: change.pinned }),
          ...(change.status && { status: change.status }),
          // Set once, so re-publishing does not move a post up the list.
          ...(change.status === 'published' && !row.published_at && { published_at: new Date() }),
        })
        .where('id', '=', id)
        .execute();
      await this.audit.record(
        {
          action: 'news.update',
          actorId: actor.userId,
          actorRoles: actor.roles,
          targetType: 'news_post',
          targetId: id,
          metadata: { fields: Object.keys(change), status: change.status ?? null },
        },
        trx,
      );
    });
    return this.get(id);
  }

  private async get(id: string): Promise<StudioNews> {
    const row = await this.db
      .selectFrom('news_posts')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) throw notFound();
    return view(row);
  }
}

function view(row: {
  id: string;
  title: LocalisedText;
  body: LocalisedText;
  status: NewsStatus;
  pinned: boolean;
  published_at: Date | null;
  updated_at: Date;
}): StudioNews {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    status: row.status,
    pinned: row.pinned,
    publishedAt: row.published_at?.toISOString() ?? null,
    updatedAt: row.updated_at.toISOString(),
  };
}
