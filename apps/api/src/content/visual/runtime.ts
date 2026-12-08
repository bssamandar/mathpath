/**
 * The picture that goes with one question a learner is given.
 *
 * It is built from the numbers stored with that very question (the same
 * ones the stem and the answer key were made from), never from a second
 * random draw. When a picture cannot be built the question is shown without
 * one: a missing picture is better than a picture that disagrees with the
 * numbers.
 */
import type { Database, LocalisedText } from '@mathpath/db';
import type { Kysely } from 'kysely';
import { pickText } from '../documents';
import { BindingError, materialize } from './bindings';
import type { ComponentName } from './handoff-v1';

export interface QuestionVisualView {
  component: string;
  mode: 'display';
  /** Alternative text for the picture, in the reader's language. */
  caption: string;
  config: Record<string, unknown>;
}

export async function questionVisual(
  db: Kysely<Database>,
  templateVersionId: string,
  params: Readonly<Record<string, string>>,
  locale: string,
  fallback: string,
  onFailure?: (error: BindingError) => void,
): Promise<QuestionVisualView | null> {
  const row = await db
    .selectFrom('question_template_versions as v')
    .innerJoin('question_templates as t', 't.id', 'v.template_id')
    .innerJoin('visual_assets as a', 'a.topic_id', 't.topic_id')
    .innerJoin('visual_asset_revisions as r', 'r.asset_id', 'a.id')
    .select(['r.component', 'r.config', 'r.bindings', 'r.prompt'])
    .where('v.id', '=', templateVersionId)
    .where('r.status', '=', 'published')
    .where('r.placement', '=', 'question_visual')
    .whereRef('r.question_ref', '=', 't.external_ref')
    .orderBy('a.external_ref')
    .executeTakeFirst();
  if (!row) return null;
  try {
    const bindings = (row.bindings ?? []) as { path: string; expr: string }[];
    return {
      component: row.component,
      mode: 'display',
      caption: pickText(row.prompt as LocalisedText, locale, fallback),
      config: materialize(row.component as ComponentName, row.config, bindings, params),
    };
  } catch (error) {
    if (error instanceof BindingError) {
      onFailure?.(error);
      return null;
    }
    throw error;
  }
}
