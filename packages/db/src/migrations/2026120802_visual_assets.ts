import { type Kysely, sql } from 'kysely';

/**
 * Interactive visuals and exercises (handoff format 1 and later).
 *
 * A visual asset is identified by its `external_ref` inside a course, so a
 * second import finds the same asset. What it shows lives in revisions that
 * follow the same draft, review, publish life as lessons: a published
 * revision is frozen (trigger below) and a change goes into a new revision.
 * Only one open revision per asset exists at a time.
 *
 * The rules that keep the content consistent are repeated here so a bug in
 * the importer cannot store a broken row: a question visual names its
 * question, a video visual its scene, and an `answer` exercise has an
 * expected answer while the other modes have none.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE visual_assets (
      id          uuid PRIMARY KEY,
      course_id   uuid NOT NULL REFERENCES courses (id),
      topic_id    uuid NOT NULL REFERENCES topics (id),
      external_ref text NOT NULL
                  CHECK (external_ref ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(external_ref) BETWEEN 3 AND 80),
      created_by  uuid NOT NULL REFERENCES users (id),
      created_at  timestamptz NOT NULL DEFAULT now(),
      UNIQUE (course_id, external_ref)
    )`.execute(db);
  await sql`CREATE INDEX visual_assets_topic_idx ON visual_assets (topic_id)`.execute(db);

  await sql`
    CREATE TABLE visual_asset_revisions (
      id               uuid PRIMARY KEY,
      asset_id         uuid NOT NULL REFERENCES visual_assets (id),
      revision_no      integer NOT NULL CHECK (revision_no >= 1),
      status           text NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft','in_review','changes_requested','approved','published','archived')),
      handoff_version  smallint NOT NULL CHECK (handoff_version IN (1, 2)),
      component        text NOT NULL CHECK (length(component) BETWEEN 2 AND 40),
      placement        text NOT NULL CHECK (placement IN ('topic_activity','question_visual','video_visual')),
      mode             text NOT NULL CHECK (mode IN ('explore','answer','display')),
      prompt           jsonb NOT NULL CHECK (jsonb_typeof(prompt) = 'object'),
      config           jsonb NOT NULL CHECK (jsonb_typeof(config) = 'object'),
      expected_answer  jsonb NULL CHECK (expected_answer IS NULL OR jsonb_typeof(expected_answer) = 'object'),
      question_ref     text NULL,
      scene_start_second integer NULL CHECK (scene_start_second >= 0),
      notes            text NULL CHECK (length(notes) <= 2000),
      content_hash     text NOT NULL,
      author_id        uuid NOT NULL REFERENCES users (id),
      created_at       timestamptz NOT NULL DEFAULT now(),
      updated_at       timestamptz NOT NULL DEFAULT now(),
      published_at     timestamptz NULL,
      UNIQUE (asset_id, revision_no),
      CHECK ((placement = 'question_visual') = (question_ref IS NOT NULL)),
      CHECK ((placement = 'video_visual') = (scene_start_second IS NOT NULL)),
      CHECK (placement = 'topic_activity' OR mode = 'display'),
      CHECK ((mode = 'answer') = (expected_answer IS NOT NULL)),
      CHECK ((status IN ('published', 'archived')) OR published_at IS NULL)
    )`.execute(db);
  await sql`
    CREATE UNIQUE INDEX visual_asset_revisions_one_open_uq
      ON visual_asset_revisions (asset_id)
      WHERE status IN ('draft','in_review','changes_requested','approved')`.execute(db);

  await sql`
    CREATE FUNCTION visual_asset_revisions_freeze() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'DELETE' THEN
        IF OLD.status IN ('published', 'archived') THEN
          RAISE EXCEPTION 'published visual revisions cannot be deleted' USING ERRCODE = 'P0001';
        END IF;
        RETURN OLD;
      END IF;
      IF OLD.status = 'archived' THEN
        RAISE EXCEPTION 'archived visual revisions are immutable' USING ERRCODE = 'P0001';
      END IF;
      IF OLD.status = 'published' AND (
           NEW.status <> 'archived'
        OR NEW.component IS DISTINCT FROM OLD.component
        OR NEW.placement IS DISTINCT FROM OLD.placement
        OR NEW.mode IS DISTINCT FROM OLD.mode
        OR NEW.prompt IS DISTINCT FROM OLD.prompt
        OR NEW.config IS DISTINCT FROM OLD.config
        OR NEW.expected_answer IS DISTINCT FROM OLD.expected_answer
        OR NEW.question_ref IS DISTINCT FROM OLD.question_ref
        OR NEW.scene_start_second IS DISTINCT FROM OLD.scene_start_second
        OR NEW.content_hash IS DISTINCT FROM OLD.content_hash
        OR NEW.published_at IS DISTINCT FROM OLD.published_at
        OR NEW.asset_id IS DISTINCT FROM OLD.asset_id
        OR NEW.revision_no IS DISTINCT FROM OLD.revision_no
      ) THEN
        RAISE EXCEPTION 'published visual revisions are immutable' USING ERRCODE = 'P0001';
      END IF;
      RETURN NEW;
    END
    $$`.execute(db);
  await sql`
    CREATE TRIGGER visual_asset_revisions_freeze
      BEFORE UPDATE OR DELETE ON visual_asset_revisions
      FOR EACH ROW EXECUTE FUNCTION visual_asset_revisions_freeze()`.execute(db);
  await sql`CREATE TRIGGER visual_asset_revisions_updated_at BEFORE UPDATE ON visual_asset_revisions
            FOR EACH ROW EXECUTE FUNCTION set_updated_at()`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE visual_asset_revisions`.execute(db);
  await sql`DROP FUNCTION visual_asset_revisions_freeze()`.execute(db);
  await sql`DROP TABLE visual_assets`.execute(db);
}
