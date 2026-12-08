import { type Kysely, sql } from 'kysely';

/**
 * News and announcements for the home page (read by everyone, written by
 * staff in the studio). Texts are plain text per language, like all content;
 * a post shows only while it is `published`. `published_at` is set the first
 * time it is published, so editing or re-publishing keeps its place in the list.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE news_posts (
      id           uuid PRIMARY KEY,
      title        jsonb NOT NULL,
      body         jsonb NOT NULL DEFAULT '{}',
      status       text NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft', 'published', 'archived')),
      pinned       boolean NOT NULL DEFAULT false,
      author_id    uuid NOT NULL REFERENCES users (id),
      created_at   timestamptz NOT NULL DEFAULT now(),
      updated_at   timestamptz NOT NULL DEFAULT now(),
      published_at timestamptz NULL,
      CHECK (jsonb_typeof(title) = 'object' AND jsonb_typeof(body) = 'object'),
      CHECK (status <> 'published' OR published_at IS NOT NULL)
    )`.execute(db);
  await sql`CREATE TRIGGER news_posts_updated_at BEFORE UPDATE ON news_posts
            FOR EACH ROW EXECUTE FUNCTION set_updated_at()`.execute(db);
  await sql`
    CREATE INDEX news_posts_live_idx
      ON news_posts (pinned DESC, published_at DESC, id)
      WHERE status = 'published'`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE news_posts`.execute(db);
}
