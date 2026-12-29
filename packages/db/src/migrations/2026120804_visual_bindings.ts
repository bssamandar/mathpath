import { type Kysely, sql } from 'kysely';

/**
 * Handoff format 2: a question visual can follow the numbers of a generated
 * question. `bindings` is a list of {path, expr}; only a question visual may
 * have one. The freeze trigger now covers it, so a published picture cannot
 * be rebound behind a learner's back.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE visual_asset_revisions
      ADD COLUMN bindings jsonb NULL
        CHECK (bindings IS NULL OR jsonb_typeof(bindings) = 'array'),
      ADD CONSTRAINT visual_bindings_only_on_question_visual
        CHECK (bindings IS NULL OR placement = 'question_visual')`.execute(db);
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
  // The trigger must stop reading the column before the column goes.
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
  await sql`ALTER TABLE visual_asset_revisions DROP CONSTRAINT visual_bindings_only_on_question_visual`.execute(
    db,
  );
  await sql`ALTER TABLE visual_asset_revisions DROP COLUMN bindings`.execute(db);
}
