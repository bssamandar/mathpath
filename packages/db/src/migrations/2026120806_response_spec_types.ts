import { type Kysely, sql } from 'kysely';

/**
 * More `response_spec` types (handoff 2): choice, multiple choice and ordering
 * need no generator and are answer exercises; matching, drag and drop and
 * figure construction are graded from the component's own config and stay in
 * `explore` mode (as in handoff 1). Typed numeric and fraction answers still
 * need a generator.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE visual_asset_revisions
      DROP CONSTRAINT visual_answer_has_key,
      DROP CONSTRAINT visual_response_spec_needs_generator`.execute(db);
  await sql`
    ALTER TABLE visual_asset_revisions
      ADD CONSTRAINT visual_answer_has_key CHECK (
        (mode = 'answer') = (
          expected_answer IS NOT NULL
          OR (response_spec IS NOT NULL
              AND response_spec ->> 'type' NOT IN ('matching', 'drag_drop', 'geometry_construction'))
        )),
      ADD CONSTRAINT visual_response_spec_shape CHECK (
        response_spec IS NULL
        OR (response_spec ->> 'type' IN ('numeric', 'fraction')
            AND mode = 'answer' AND generator IS NOT NULL)
        OR (response_spec ->> 'type' IN ('single_choice', 'multiple_choice', 'ordering')
            AND mode = 'answer')
        OR (response_spec ->> 'type' IN ('matching', 'drag_drop', 'geometry_construction')
            AND mode = 'explore')
      )`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE visual_asset_revisions
      DROP CONSTRAINT visual_answer_has_key,
      DROP CONSTRAINT visual_response_spec_shape`.execute(db);
  await sql`
    ALTER TABLE visual_asset_revisions
      ADD CONSTRAINT visual_answer_has_key
        CHECK ((mode = 'answer') = (expected_answer IS NOT NULL OR response_spec IS NOT NULL)),
      ADD CONSTRAINT visual_response_spec_needs_generator
        CHECK (response_spec IS NULL OR (mode = 'answer' AND generator IS NOT NULL))`.execute(db);
}
