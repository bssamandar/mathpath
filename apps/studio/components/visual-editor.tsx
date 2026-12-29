'use client';

import { api } from '@mathpath/client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { ActivityPreview } from '../../web/components/activity-preview';
import { I18nProvider } from '../../web/components/i18n-provider';
import { errorMessage } from '../lib/editor';
import { t } from '../lib/i18n';
import {
  type Asset,
  type CheckResponse,
  COMPONENTS,
  type ConfigField,
  configFields,
  CONTENT_LOCALES,
  type Draft,
  hasError,
  issuesUnder,
  JSON_FIELDS,
  MODES,
  nextActions,
  PLACEMENTS,
  type RevisionStatus,
  setField,
  starterFor,
  toDraft,
  toInput,
} from '../lib/visuals';
import { Badge, Button, ErrorText, Field } from './ui';

interface Detail {
  revisionId: string;
  topicId: string;
  revisionNo: number;
  status: RevisionStatus;
  handoffVersion: 1 | 2;
  asset: Asset;
}

/**
 * Edits one interactive exercise: typed fields, a live picture, the 20 variants
 * of a generated one, and the draft / review / publish steps. Every rule is the
 * API's; this screen only sends the draft to be checked while it is typed.
 */
export function VisualEditor({
  topicId,
  revisionId,
  roles,
}: {
  topicId: string;
  revisionId: string;
  roles: string[];
}) {
  const router = useRouter();
  const isNew = revisionId === 'new';
  const [draft, setDraft] = useState<Draft | null>(isNew ? starterFor('triangle_area') : null);
  const [status, setStatus] = useState<RevisionStatus | 'new'>(isNew ? 'new' : 'draft');
  const [revisionNo, setRevisionNo] = useState(1);
  const [result, setResult] = useState<CheckResponse | null>(null);
  const [checking, setChecking] = useState(false);
  const [wide, setWide] = useState(false);
  const [lang, setLang] = useState<(typeof CONTENT_LOCALES)[number]>('uz-Latn');
  const [variant, setVariant] = useState(0);
  const [parseError, setParseError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const serial = useRef(0);

  useEffect(() => {
    if (isNew) return;
    api<Detail>(`/studio/visual-revisions/${revisionId}`)
      .then((d) => {
        setDraft(toDraft(d.asset, d.handoffVersion));
        setStatus(d.status);
        setRevisionNo(d.revisionNo);
      })
      .catch((e: unknown) => setError(errorMessage(t, e)));
  }, [isNew, revisionId]);

  // Check while typing: wait for a pause, and ignore answers that arrive late.
  useEffect(() => {
    if (!draft) return;
    const input = toInput(draft);
    if (!input.ok) {
      setParseError(t('visuals.badJson', { field: input.field, message: input.message }));
      return;
    }
    setParseError(null);
    const mine = ++serial.current;
    setChecking(true);
    const timer = setTimeout(() => {
      api<CheckResponse>(`/studio/topics/${topicId}/visuals/check`, {
        method: 'POST',
        body: { ...input.input, variants: wide ? 20 : 1 },
      })
        .then((r) => {
          if (mine !== serial.current) return;
          setResult(r);
          setVariant((v) => Math.min(v, Math.max(0, r.variants.length - 1)));
        })
        .catch((e: unknown) => mine === serial.current && setError(errorMessage(t, e)))
        .finally(() => mine === serial.current && setChecking(false));
    }, 500);
    return () => clearTimeout(timer);
  }, [draft, topicId, wide]);

  const idBase = useId();
  if (!draft) return error ? <ErrorText message={error} /> : null;
  const editable = status === 'new' || status === 'draft' || status === 'changes_requested';
  const actions = status === 'new' ? ['save' as const] : nextActions(status);
  const patch = (p: Partial<Draft>) => setDraft({ ...draft, ...p });
  const issues = result?.issues ?? [];

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await work();
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      const input = toInput(draft);
      if (!input.ok) return;
      const saved = await api<{ revisionId: string; revisionNo: number; status: RevisionStatus }>(
        `/studio/topics/${topicId}/visuals`,
        { method: 'POST', body: input.input },
      );
      setNote(t('visuals.saved'));
      setStatus(saved.status);
      setRevisionNo(saved.revisionNo);
      if (isNew) router.replace(`/topics/${topicId}/visuals/${saved.revisionId}`);
    });
  const step = (what: 'submit' | 'publish' | 'review', body?: object) =>
    run(async () => {
      const r = await api<{ status?: RevisionStatus }>(
        `/studio/visual-revisions/${revisionId}/${what}`,
        { method: 'POST', body: body ?? {} },
      );
      setStatus(r.status ?? 'published');
    });

  const current = result?.variants[variant];
  const view = current?.views[lang];
  return (
    <div className="visual-editor">
      <p>
        <Link href={`/topics/${topicId}/visuals`}>{t('visuals.toTopic')}</Link>
      </p>
      <h1>{t('visuals.editor')}</h1>
      <div className="statusbar" role="status">
        {status !== 'new' && <Badge tone={status}>{t(`status.${status}`)}</Badge>}
        <span>{t('visuals.revision', { n: revisionNo })}</span>
        {checking && <span>{t('visuals.checking')}</span>}
        {!checking && result && <span>{result.ok ? t('visuals.ok') : t('visuals.problems')}</span>}
      </div>
      {!editable && (
        <p className="hint">{t('visuals.readOnly', { status: t(`status.${status}`) })}</p>
      )}

      <div className="visual-editor-grid">
        <section aria-label={t('visuals.editor')}>
          <div className="field">
            <label htmlFor={`${idBase}-c`}>{t('visuals.component')}</label>
            <select
              id={`${idBase}-c`}
              value={draft.component}
              disabled={!editable || status !== 'new'}
              onChange={(e) => setDraft(starterFor(e.target.value))}
            >
              {COMPONENTS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <Field
            label={t('visuals.ref')}
            value={draft.externalRef}
            disabled={!editable || status !== 'new'}
            onChange={(externalRef) => patch({ externalRef })}
          />
          <div className="row">
            <Select
              label={t('visuals.placement')}
              value={draft.placement}
              options={PLACEMENTS}
              disabled={!editable}
              onChange={(placement) => patch({ placement })}
            />
            <Select
              label={t('visuals.mode')}
              value={draft.mode}
              options={MODES}
              disabled={!editable}
              onChange={(mode) => patch({ mode })}
            />
            <Select
              label={t('visuals.version')}
              value={String(draft.handoffVersion) as '1' | '2'}
              options={['1', '2']}
              disabled={!editable}
              onChange={(v) => patch({ handoffVersion: v === '2' ? 2 : 1 })}
            />
          </div>
          {draft.placement === 'question_visual' && (
            <Field
              label={t('visuals.questionRef')}
              value={draft.questionRef}
              disabled={!editable}
              onChange={(questionRef) => patch({ questionRef })}
            />
          )}
          {draft.placement === 'video_visual' && (
            <Field
              label={t('visuals.sceneSecond')}
              value={draft.sceneStartSecond}
              inputMode="numeric"
              disabled={!editable}
              onChange={(sceneStartSecond) => patch({ sceneStartSecond })}
            />
          )}
          <Field
            label={t('visuals.promptUz')}
            hint={t('visuals.promptHint')}
            multiline
            value={draft.prompt['uz-Latn']}
            disabled={!editable}
            onChange={(v) => patch({ prompt: { ...draft.prompt, 'uz-Latn': v } })}
          />
          <Field
            label={t('visuals.promptRu')}
            multiline
            value={draft.prompt.ru}
            disabled={!editable}
            onChange={(v) => patch({ prompt: { ...draft.prompt, ru: v } })}
          />

          <h2>{t('visuals.config')}</h2>
          <ConfigForm
            config={draft.config}
            disabled={!editable}
            onChange={(config) => patch({ config })}
          />
          <ErrorList issues={issuesUnder(issues, '/assets/0/config')} />

          <details>
            <summary>{t('visuals.advanced')}</summary>
            {JSON_FIELDS.map((key) => (
              <div key={key}>
                <Field
                  label={key}
                  multiline
                  spellCheck={false}
                  className="mono"
                  value={draft.json[key]}
                  disabled={!editable}
                  onChange={(v) => patch({ json: { ...draft.json, [key]: v } })}
                />
                <ErrorList issues={issuesUnder(issues, `/assets/0/${key}`)} />
              </div>
            ))}
          </details>
          <Field
            label={t('visuals.notes')}
            multiline
            value={draft.notes}
            disabled={!editable}
            onChange={(notes) => patch({ notes })}
          />
        </section>

        <section aria-label={t('visuals.preview')} className="visual-preview">
          <h2>{t('visuals.preview')}</h2>
          <div className="row">
            <Select
              label={t('visuals.previewLang')}
              value={lang}
              options={CONTENT_LOCALES}
              onChange={(v: string) => setLang(v as (typeof CONTENT_LOCALES)[number])}
            />
            {(result?.variants.length ?? 0) > 1 && (
              <Select
                label={t('visuals.params')}
                value={String(variant) as string}
                options={result!.variants.map((_, i) => String(i))}
                onChange={(v) => setVariant(Number(v))}
              />
            )}
          </div>
          {view && (
            <I18nProvider locale={lang}>
              <ActivityPreview
                key={`${variant}-${lang}-${current?.seed}`}
                activity={view as never}
              />
            </I18nProvider>
          )}
          {current && (
            <p className="hint">
              {Object.keys(current.params).length > 0 &&
                `${Object.entries(current.params)
                  .map(([k, v]) => `${k} = ${v}`)
                  .join(', ')} · `}
              {t('visuals.variantAnswer')}: <strong>{current.answer ?? '—'}</strong>
            </p>
          )}
          <Button type="button" variant="secondary" onClick={() => setWide(!wide)}>
            {wide ? t('visuals.variantsHide') : t('visuals.variants')}
          </Button>
          {wide && result && result.variants.length > 1 && (
            <table className="variants">
              <tbody>
                {result.variants.map((v, i) => (
                  <tr key={v.seed} aria-selected={i === variant}>
                    <td>
                      <button type="button" className="link" onClick={() => setVariant(i)}>
                        {v.seed}
                      </button>
                    </td>
                    <td>
                      {Object.entries(v.params)
                        .map(([k, x]) => `${k}=${x}`)
                        .join(' ')}
                    </td>
                    <td>{v.answer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h2>{t('visuals.problems')}</h2>
          {parseError && <ErrorText message={parseError} />}
          <ErrorList issues={issues} all />
        </section>
      </div>

      <ErrorText message={error} />
      {note && <p role="status">{note}</p>}
      <div className="row">
        {actions.includes('save') && editable && (
          <Button
            busy={busy}
            disabled={!result || hasError(issues) || !!parseError}
            onClick={() => void save()}
          >
            {t('visuals.save')}
          </Button>
        )}
        {actions.includes('submit') && editable && status !== 'new' && (
          <Button busy={busy} variant="secondary" onClick={() => void step('submit')}>
            {t('visuals.submit')}
          </Button>
        )}
        {actions.includes('review') && (roles.includes('reviewer') || roles.includes('admin')) && (
          <>
            <Field label={t('visuals.comment')} value={comment} onChange={setComment} />
            <Button
              busy={busy}
              onClick={() =>
                void step('review', { decision: 'approved', comment: comment || undefined })
              }
            >
              {t('visuals.approve')}
            </Button>
            <Button
              busy={busy}
              variant="secondary"
              onClick={() =>
                void step('review', {
                  decision: 'changes_requested',
                  comment: comment || undefined,
                })
              }
            >
              {t('visuals.requestChanges')}
            </Button>
          </>
        )}
        {actions.includes('publish') && roles.includes('admin') && (
          <Button busy={busy} onClick={() => void step('publish')}>
            {t('visuals.publish')}
          </Button>
        )}
      </div>
    </div>
  );
}

function ErrorList({
  issues,
  all = false,
}: {
  issues: readonly { severity: string; pointer: string; code: string; message: string }[];
  all?: boolean;
}) {
  if (issues.length === 0) return null;
  return (
    <ul className="issues">
      {issues.map((i, n) => (
        <li key={`${i.code}-${n}`} className={i.severity === 'error' ? 'error' : 'hint'}>
          <code>{i.code}</code> {all && <code>{i.pointer}</code>} {i.message}
        </li>
      ))}
    </ul>
  );
}

function Select<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  disabled?: boolean;
  onChange(v: T): void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </div>
  );
}

/** One input per top-level key of the component's config; nested data is edited as JSON. */
function ConfigForm({
  config,
  disabled,
  onChange,
}: {
  config: Record<string, unknown>;
  disabled: boolean;
  onChange(config: Record<string, unknown>): void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Half-typed text (a number mid-edit, JSON being written) lives here until it parses.
  const [typing, setTyping] = useState<Record<string, string>>({});
  const apply = (
    f: ConfigField,
    raw: string | boolean,
    locale?: (typeof CONTENT_LOCALES)[number],
  ) => {
    const key = locale ? `${f.key}.${locale}` : f.key;
    setTyping((s) => ({ ...s, [key]: String(raw) }));
    const r = setField(config, f, raw, locale);
    setErrors((e) => ({
      ...e,
      [f.key]: r.error === 'number' ? t('visuals.badNumber') : (r.error ?? ''),
    }));
    if (!r.error) onChange(r.config);
  };
  return (
    <div className="config-form">
      {configFields(config).map((f) => {
        if (f.kind === 'boolean')
          return (
            <label key={f.key} className="check">
              <input
                type="checkbox"
                checked={f.value as boolean}
                disabled={disabled}
                onChange={(e) => apply(f, e.target.checked)}
              />{' '}
              {f.key}
            </label>
          );
        if (f.kind === 'bilingual')
          return (
            <fieldset key={f.key}>
              <legend>{f.key}</legend>
              {CONTENT_LOCALES.map((l) => (
                <Field
                  key={l}
                  label={`${f.key} (${l})`}
                  value={(f.value as Record<string, string>)[l] ?? ''}
                  disabled={disabled}
                  onChange={(v) => apply(f, v, l)}
                />
              ))}
            </fieldset>
          );
        const text =
          typing[f.key] ?? (f.kind === 'json' ? JSON.stringify(f.value) : String(f.value));
        return (
          <Field
            key={f.key}
            label={f.key}
            multiline={f.kind === 'json'}
            className={f.kind === 'json' ? 'mono' : undefined}
            inputMode={f.kind === 'number' ? 'decimal' : undefined}
            value={text}
            error={errors[f.key] || undefined}
            disabled={disabled}
            onChange={(v) => apply(f, v)}
          />
        );
      })}
    </div>
  );
}
