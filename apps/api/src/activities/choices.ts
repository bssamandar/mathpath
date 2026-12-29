/**
 * Choice, multiple-choice and ordering exercises (handoff 2 `responseSpec`).
 * Text may use `{expr}` placeholders and an option can be right "when" an
 * expression of the drawn numbers holds, so the key follows the instance.
 * Everything runs on the server; learners only get ids and text.
 */
import { calc, Rational } from '@mathpath/questions';
import { renderPrompt } from '../content/visual/generated';
import type { ResponseSpec } from '../content/visual/generated';
import { shuffled } from './grading';

type Text = Record<string, string>;
type ChoiceSpec = Extract<ResponseSpec, { type: 'single_choice' | 'multiple_choice' | 'ordering' }>;

export interface ResolvedItem {
  id: string;
  text: Text;
  correct: boolean;
}

const scopeVars = (params: Record<string, string>): Record<string, Rational> => {
  const out: Record<string, Rational> = {};
  for (const [k, v] of Object.entries(params)) {
    const r = Rational.parse(v);
    if (r) out[k] = r;
  }
  return out;
};

/** The options (or items) of an instance with their text filled and their rightness decided. */
export function resolveChoices(spec: ChoiceSpec, params: Record<string, string>): ResolvedItem[] {
  if (spec.type === 'ordering') {
    return spec.items.map((i) => ({ id: i.id, text: renderPrompt(i.text, params), correct: true }));
  }
  const vars = scopeVars(params);
  return spec.options.map((o) => {
    let correct = o.correct === true;
    if (o.correctWhen !== undefined) {
      const v = calc(o.correctWhen, vars);
      if (typeof v !== 'boolean')
        throw new Error(`correctWhen of "${o.id}" is not a yes/no expression`);
      correct = v;
    }
    return { id: o.id, text: renderPrompt(o.text, params), correct };
  });
}

/** What the learner is shown: ids and text in a per-instance shuffled order, no key. */
export function choiceView(
  spec: ChoiceSpec,
  params: Record<string, string>,
  seed: string,
  locale: string,
  fallback: string,
): { id: string; text: string }[] {
  const items = resolveChoices(spec, params);
  const order =
    spec.type === 'single_choice' ? items.map((_, i) => i) : shuffled(items.length, seed);
  const pick = (t: Text) => t[locale] ?? t[fallback] ?? Object.values(t)[0] ?? '';
  return order.map((k) => ({ id: items[k]!.id, text: pick(items[k]!.text) }));
}

export interface ChoiceAnswer {
  choice?: string | undefined;
  choices?: string[] | undefined;
  order?: string[] | undefined;
}

/** Marks an answer; `null` when the learner sent nothing of the right kind (not a try). */
export function gradeChoice(
  spec: ChoiceSpec,
  params: Record<string, string>,
  given: ChoiceAnswer,
): boolean | null {
  const items = resolveChoices(spec, params);
  const ids = new Set(items.map((i) => i.id));
  if (spec.type === 'single_choice') {
    if (given.choice === undefined) return null;
    return items.find((i) => i.id === given.choice)?.correct === true;
  }
  if (spec.type === 'multiple_choice') {
    if (given.choices === undefined) return null;
    const chosen = new Set(given.choices.filter((c) => ids.has(c)));
    if (chosen.size !== given.choices.length) return false;
    return items.every((i) => i.correct === chosen.has(i.id));
  }
  if (given.order === undefined) return null;
  return given.order.length === items.length && given.order.every((id, k) => items[k]!.id === id);
}

/** Problems with a spec for one draw: the author's mistakes, found at import. */
export function choiceProblems(spec: ChoiceSpec, params: Record<string, string>): string | null {
  try {
    const items = resolveChoices(spec, params);
    if (spec.type === 'single_choice') {
      const n = items.filter((i) => i.correct).length;
      if (n !== 1) return `exactly one option must be right, ${n} are`;
    }
    if (spec.type === 'multiple_choice') {
      const n = items.filter((i) => i.correct).length;
      if (n < 1) return 'at least one option must be right';
      if (n === items.length) return 'not every option can be right';
    }
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'cannot resolve the options';
  }
}
