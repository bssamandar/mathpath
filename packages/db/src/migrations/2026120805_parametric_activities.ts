import { type Kysely, sql } from 'kysely';

/**
 * Handoff format 2: an exercise whose numbers are drawn per learner.
 *
 * `generator` holds `variables` and `constraints` (the question grammar);
 * `response_spec` says how an `answer` exercise is graded from those numbers
 * (an expression, not a stored value). The server issues an instance (a seed
 * and the numbers it gave) and grades against that instance only, so the
 * browser never supplies a parameter it is trusted on.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE visual_asset_revisions
      ADD COLUMN generator jsonb NULL
        CHECK (generator IS NULL OR jsonb_typeof(generator) = 'object'),
      ADD COLUMN response_spec jsonb NULL
        CHECK (response_spec IS NULL OR jsonb_typeof(response_spec) = 'object')`.execute(db);

  // The old "answer mode has an expected answer" rule has a generated name: find it.
  const found = await sql<{ conname: string }>`
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'visual_asset_revisions'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%expected_answer IS NOT NULL%'
      AND pg_get_constraintdef(oid) LIKE '%answer%'
      AND pg_get_constraintdef(oid) LIKE '%mode%'`.execute(db);
  for (const row of found.rows) {
    await sql`ALTER TABLE visual_asset_revisions DROP CONSTRAINT ${sql.id(row.conname)}`.execute(
      db,
    );
  }
  await sql`ALTER TABLE visual_asset_revisions DROP CONSTRAINT visual_bindings_only_on_question_visual`.execute(
    db,
  );
  await sql`
    ALTER TABLE visual_asset_revisions
      ADD CONSTRAINT visual_answer_has_key
        CHECK ((mode = 'answer') = (expected_answer IS NOT NULL OR response_spec IS NOT NULL)),
      ADD CONSTRAINT visual_one_answer_source
        CHECK (expected_answer IS NULL OR response_spec IS NULL),
      ADD CONSTRAINT visual_generator_only_on_activity
        CHECK (generator IS NULL OR placement = 'topic_activity'),
      ADD CONSTRAINT visual_response_spec_needs_generator
        CHECK (response_spec IS NULL OR (mode = 'answer' AND generator IS NOT NULL)),
      ADD CONSTRAINT visual_bindings_placement
        CHECK (bindings IS NULL OR placement = 'question_visual' OR generator IS NOT NULL)`.execute(
    db,
  );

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
    CREATE TABLE activity_instances (
      id          uuid PRIMARY KEY,
      user_id     uuid NOT NULL REFERENCES users (id),
      revision_id uuid NOT NULL REFERENCES visual_asset_revisions (id),
      seed        text NOT NULL,
      params      jsonb NOT NULL CHECK (jsonb_typeof(params) = 'object'),
      created_at  timestamptz NOT NULL DEFAULT now()
    )`.execute(db);
  await sql`
    CREATE INDEX activity_instances_user_idx
      ON activity_instances (user_id, revision_id, created_at DESC)`.execute(db);
  await sql`ALTER TABLE activity_attempts ADD COLUMN instance_id uuid NULL REFERENCES activity_instances (id)`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE activity_attempts DROP COLUMN instance_id`.execute(db);
  await sql`DROP TABLE activity_instances`.execute(db);
  // The trigger must stop reading the new columns before they go.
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
  await sql`
    ALTER TABLE visual_asset_revisions
      DROP CONSTRAINT visual_answer_has_key,
      DROP CONSTRAINT visual_one_answer_source,
      DROP CONSTRAINT visual_generator_only_on_activity,
      DROP CONSTRAINT visual_response_spec_needs_generator,
      DROP CONSTRAINT visual_bindings_placement,
      DROP COLUMN generator,
      DROP COLUMN response_spec`.execute(db);
  await sql`
    ALTER TABLE visual_asset_revisions
      ADD CONSTRAINT visual_asset_revisions_answer_check CHECK ((mode = 'answer') = (expected_answer IS NOT NULL)),
      ADD CONSTRAINT visual_bindings_only_on_question_visual
        CHECK (bindings IS NULL OR placement = 'question_visual')`.execute(db);
}
