import { type Kysely, sql } from 'kysely';

/**
 * Pictures and videos tied to what they illustrate: a topic, a question
 * template, or a moment of a video. Every link carries the alternative text
 * in both content languages (accessibility is not optional).
 *
 * `media_assets.external_ref` and `sha256` make a media import repeatable: the
 * same reference with the same bytes is a no-op; the same reference with other
 * bytes is a conflict the author must resolve on purpose.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE media_assets
      ADD COLUMN external_ref text NULL UNIQUE
        CHECK (external_ref IS NULL OR external_ref ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
      ADD COLUMN sha256 text NULL CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$')`.execute(db);
  await sql`
    CREATE TABLE media_links (
      id                   uuid PRIMARY KEY,
      media_id             uuid NOT NULL REFERENCES media_assets (id),
      target_type          text NOT NULL CHECK (target_type IN ('topic', 'question', 'video_scene')),
      topic_id             uuid REFERENCES topics (id),
      question_template_id uuid REFERENCES question_templates (id),
      video_id             uuid REFERENCES media_assets (id),
      scene_start_second   integer CHECK (scene_start_second >= 0),
      alt                  jsonb NOT NULL CHECK (jsonb_typeof(alt) = 'object'),
      caption              jsonb CHECK (caption IS NULL OR jsonb_typeof(caption) = 'object'),
      created_by           uuid NOT NULL REFERENCES users (id),
      created_at           timestamptz NOT NULL DEFAULT now(),
      CHECK (
        (target_type = 'topic' AND topic_id IS NOT NULL
           AND question_template_id IS NULL AND video_id IS NULL AND scene_start_second IS NULL)
        OR (target_type = 'question' AND question_template_id IS NOT NULL
           AND topic_id IS NULL AND video_id IS NULL AND scene_start_second IS NULL)
        OR (target_type = 'video_scene' AND video_id IS NOT NULL AND scene_start_second IS NOT NULL
           AND topic_id IS NULL AND question_template_id IS NULL)
      )
    )`.execute(db);
  await sql`
    CREATE UNIQUE INDEX media_links_unique ON media_links (
      media_id, target_type,
      COALESCE(topic_id, '00000000-0000-0000-0000-000000000000'),
      COALESCE(question_template_id, '00000000-0000-0000-0000-000000000000'),
      COALESCE(video_id, '00000000-0000-0000-0000-000000000000'),
      COALESCE(scene_start_second, -1))`.execute(db);
  await sql`CREATE INDEX media_links_topic_idx ON media_links (topic_id) WHERE topic_id IS NOT NULL`.execute(
    db,
  );
  await sql`CREATE INDEX media_links_question_idx ON media_links (question_template_id) WHERE question_template_id IS NOT NULL`.execute(
    db,
  );
  await sql`CREATE INDEX media_links_video_idx ON media_links (video_id) WHERE video_id IS NOT NULL`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE media_links`.execute(db);
  await sql`ALTER TABLE media_assets DROP COLUMN sha256, DROP COLUMN external_ref`.execute(db);
}
