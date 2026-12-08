/**
 * The visual (interactive exercise) editor's model, free of React so it can be
 * tested alone. A draft holds what the author types; `toInput` turns it into
 * the body the API checks (`POST /studio/topics/{id}/visuals/check`), and
 * `toDraft` reads a stored exercise back. The API owns every rule: nothing
 * here decides whether an exercise is valid.
 */
import starters from './starters.json';

export const CONTENT_LOCALES = ['uz-Latn', 'ru'] as const;
export type Bilingual = Record<(typeof CONTENT_LOCALES)[number], string>;

export type Asset = Record<string, unknown>;
export const COMPONENTS = Object.keys(starters).sort();
export const PLACEMENTS = ['topic_activity', 'question_visual', 'video_visual'] as const;
export const MODES = ['display', 'explore', 'answer'] as const;

/** Fields kept as JSON text in the editor (handoff format 2 and the answer). */
export const JSON_FIELDS = [
  'expectedAnswer',
  'variables',
  'constraints',
  'bindings',
  'responseSpec',
  'explore',
] as const;
export type JsonField = (typeof JSON_FIELDS)[number];

export interface StudioIssue {
  severity: 'error' | 'warning';
  pointer: string;
  code: string;
  message: string;
}

export interface VariantView {
  seed: string;
  params: Record<string, string>;
  answer: string | null;
  views: Record<string, PreviewActivity>;
}
export interface PreviewActivity {
  revisionId: string;
  ref: string;
  component: string;
  mode: 'explore' | 'answer' | 'display';
  kind: string;
  options?: { id: string; text: string }[];
  supported: boolean;
  prompt: string;
  config: Record<string, unknown>;
  unit: string | null;
  done: boolean;
  instanceId?: string;
  explore?: unknown;
}
export interface CheckResponse {
  ok: boolean;
  issues: StudioIssue[];
  canonical: Record<string, unknown> | null;
  variants: VariantView[];
}

export interface Draft {
  handoffVersion: 1 | 2;
  externalRef: string;
  placement: (typeof PLACEMENTS)[number];
  mode: (typeof MODES)[number];
  prompt: Bilingual;
  component: string;
  config: Record<string, unknown>;
  json: Record<JsonField, string>;
  questionRef: string;
  sceneStartSecond: string;
  notes: string;
}

const emptyJson = (): Record<JsonField, string> => ({
  expectedAnswer: '',
  variables: '',
  constraints: '',
  bindings: '',
  responseSpec: '',
  explore: '',
});

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

/** A stored or starter exercise as the editor holds it. */
export function toDraft(asset: Asset, handoffVersion: 1 | 2): Draft {
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const prompt = (asset.prompt ?? {}) as Partial<Bilingual>;
  const json = emptyJson();
  for (const key of JSON_FIELDS) if (asset[key] !== undefined) json[key] = pretty(asset[key]);
  return {
    handoffVersion,
    externalRef: text(asset.externalRef),
    placement: (asset.placement as Draft['placement']) ?? 'topic_activity',
    mode: (asset.mode as Draft['mode']) ?? 'explore',
    prompt: { 'uz-Latn': prompt['uz-Latn'] ?? '', ru: prompt.ru ?? '' },
    component: text(asset.component),
    config: (asset.config as Record<string, unknown>) ?? {},
    json,
    questionRef: text(asset.questionRef),
    sceneStartSecond:
      typeof asset.sceneStartSecond === 'number' ? String(asset.sceneStartSecond) : '',
    notes: text(asset.notes),
  };
}

export function starterFor(component: string): Draft {
  const s = (starters as Record<string, { handoffVersion: 1 | 2; asset: Asset }>)[component];
  if (!s) throw new Error(`no starter for ${component}`);
  return toDraft(JSON.parse(JSON.stringify(s.asset)) as Asset, s.handoffVersion);
}

export type Parsed = { ok: true; value: unknown } | { ok: false; message: string };
export function parseJson(text: string): Parsed {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'JSON' };
  }
}

/** The body for the check and save endpoints, or the JSON field that does not parse. */
export function toInput(
  d: Draft,
):
  | { ok: true; input: { handoffVersion: 1 | 2; asset: Asset } }
  | { ok: false; field: string; message: string } {
  const asset: Asset = {
    externalRef: d.externalRef.trim(),
    placement: d.placement,
    mode: d.mode,
    prompt: { 'uz-Latn': d.prompt['uz-Latn'], ru: d.prompt.ru },
    component: d.component,
    config: d.config,
  };
  for (const key of JSON_FIELDS) {
    if (d.json[key].trim() === '') continue;
    const p = parseJson(d.json[key]);
    if (!p.ok) return { ok: false, field: key, message: p.message };
    asset[key] = p.value;
  }
  if (d.placement === 'question_visual' && d.questionRef.trim())
    asset.questionRef = d.questionRef.trim();
  if (d.placement === 'video_visual' && d.sceneStartSecond.trim() !== '')
    asset.sceneStartSecond = Number(d.sceneStartSecond);
  if (d.notes.trim()) asset.notes = d.notes;
  return { ok: true, input: { handoffVersion: d.handoffVersion, asset } };
}

/* ---------- the config form ---------- */

export type FieldKind = 'number' | 'boolean' | 'text' | 'bilingual' | 'json';
export interface ConfigField {
  key: string;
  kind: FieldKind;
  value: unknown;
}

const isBilingual = (v: unknown): v is Bilingual =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.keys(v).length > 0 &&
  Object.keys(v).every((k) => (CONTENT_LOCALES as readonly string[]).includes(k)) &&
  Object.values(v).every((x) => typeof x === 'string');

/** One input per top-level key; anything nested is edited as JSON. */
export function configFields(config: Record<string, unknown>): ConfigField[] {
  return Object.entries(config).map(([key, value]) => ({
    key,
    value,
    kind:
      typeof value === 'number'
        ? 'number'
        : typeof value === 'boolean'
          ? 'boolean'
          : typeof value === 'string'
            ? 'text'
            : isBilingual(value)
              ? 'bilingual'
              : 'json',
  }));
}

/**
 * Sets one config key from what the author typed. A number that does not parse
 * keeps the old value and says so, so the box never holds a half-typed number as data.
 */
export function setField(
  config: Record<string, unknown>,
  field: ConfigField,
  raw: string | boolean,
  locale?: (typeof CONTENT_LOCALES)[number],
): { config: Record<string, unknown>; error: string | null } {
  const next = { ...config };
  if (field.kind === 'boolean') next[field.key] = raw === true;
  else if (field.kind === 'text') next[field.key] = String(raw);
  else if (field.kind === 'number') {
    const n = Number(String(raw).replace(',', '.'));
    if (String(raw).trim() === '' || !Number.isFinite(n)) return { config, error: 'number' };
    next[field.key] = n;
  } else if (field.kind === 'bilingual') {
    if (!locale) throw new Error('a language is needed');
    next[field.key] = { ...(field.value as Bilingual), [locale]: String(raw) };
  } else {
    const p = parseJson(String(raw));
    if (!p.ok) return { config, error: p.message };
    next[field.key] = p.value;
  }
  return { config: next, error: null };
}

/** Issues whose pointer is at or under `prefix` (for showing them beside a field). */
export const issuesUnder = (issues: readonly StudioIssue[], prefix: string): StudioIssue[] =>
  issues.filter((i) => i.pointer === prefix || i.pointer.startsWith(`${prefix}/`));

export const hasError = (issues: readonly StudioIssue[]) =>
  issues.some((i) => i.severity === 'error');

/** Statuses a revision goes through, and what the author or reviewer may do next. */
export type RevisionStatus =
  | 'draft'
  | 'in_review'
  | 'changes_requested'
  | 'approved'
  | 'published'
  | 'archived';
export function nextActions(status: RevisionStatus): ('save' | 'submit' | 'review' | 'publish')[] {
  switch (status) {
    case 'draft':
    case 'changes_requested':
      return ['save', 'submit'];
    case 'in_review':
      return ['review'];
    case 'approved':
      return ['publish'];
    default:
      return [];
  }
}
