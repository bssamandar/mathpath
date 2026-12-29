import { type Kysely, sql } from 'kysely';

/**
 * What a learner did in an interactive exercise (handoff format 1).
 *
 * One row per try. `correct` is decided by the server from the stored
 * expected answer and is null for an `explore` exercise, which has nothing
 * to grade: the row then only says the learner finished it. The learner's
 * input is kept as sent (small, bounded JSON) so a disputed result can be
 * explained later.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE activity_attempts (
      id          uuid PRIMARY KEY,
      user_id     uuid NOT NULL REFERENCES users (id),
      revision_id uuid NOT NULL REFERENCES visual_asset_revisions (id),
      answer      jsonb NULL CHECK (answer IS NULL OR jsonb_typeof(answer) = 'object'),
      correct     boolean NULL,
      created_at  timestamptz NOT NULL DEFAULT now()
    )`.execute(db);
  await sql`
    CREATE INDEX activity_attempts_user_idx
      ON activity_attempts (user_id, revision_id, created_at DESC)`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE activity_attempts`.execute(db);
}
