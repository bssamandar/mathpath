import { type Kysely, sql } from 'kysely';

/**
 * Handoff 2: a parametric explore exercise. The learner moves sliders; the
 * server rebuilds the picture from the slider values through the same
 * `bindings` and the same exact evaluator, and returns read-outs worked out by
 * formula. `explore` holds `{parameters, readouts}`.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE visual_asset_revisions
      ADD COLUMN explore jsonb NULL
        CHECK (explore IS NULL OR jsonb_typeof(explore) = 'object'),
      ADD CONSTRAINT visual_explore_shape
        CHECK (explore IS NULL OR (
          placement = 'topic_activity' AND mode = 'explore'
          AND generator IS NULL AND response_spec IS NULL AND bindings IS NOT NULL))`.execute(db);
  await sql`
    ALTER TABLE visual_asset_revisions
      DROP CONSTRAINT visual_bindings_placement,
      ADD CONSTRAINT visual_bindings_placement
        CHECK (bindings IS NULL OR placement = 'question_visual'
               OR generator IS NOT NULL OR explore IS NOT NULL)`.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION visual_asset_revisions_freeze() RETURNS trigger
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
        OR NEW.bindings IS DISTINCT FROM OLD.bindings
        OR NEW.generator IS DISTINCT FROM OLD.generator
        OR NEW.response_spec IS DISTINCT FROM OLD.response_spec
        OR NEW.explore IS DISTINCT FROM OLD.explore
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
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE OR REPLACE FUNCTION visual_asset_revisions_freeze() RETURNS trigger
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
        OR NEW.bindings IS DISTINCT FROM OLD.bindings
        OR NEW.generator IS DISTINCT FROM OLD.generator
        OR NEW.response_spec IS DISTINCT FROM OLD.response_spec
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
    ALTER TABLE visual_asset_revisions
      DROP CONSTRAINT visual_explore_shape,
      DROP CONSTRAINT visual_bindings_placement`.execute(db);
  await sql`
    ALTER TABLE visual_asset_revisions
      DROP COLUMN explore,
      ADD CONSTRAINT visual_bindings_placement
        CHECK (bindings IS NULL OR placement = 'question_visual' OR generator IS NOT NULL)`.execute(
    db,
  );
}
