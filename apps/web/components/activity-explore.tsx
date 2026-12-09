'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { ExploreState } from '../lib/activities';
import { formatNumber, unitLabel } from '../lib/activities';
import { useI18n } from './i18n-provider';

/**
 * Sliders for a parametric explore exercise. The server rebuilds the picture
 * and the read-outs for every position (one formula source, no maths here).
 */
export function ExploreControls({
  revisionId,
  explore,
  onMove,
}: {
  revisionId: string;
  explore: ExploreState;
  onMove(next: { config: Record<string, unknown>; explore: ExploreState }): void;
}) {
  const { t, locale } = useI18n();
  const [values, setValues] = useState<Record<string, number>>(() =>
    Object.fromEntries(explore.parameters.map((p) => [p.name, p.value])),
  );
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const ticket = (latest.current += 1);
    const timer = setTimeout(() => {
      api<{ config: Record<string, unknown>; explore: ExploreState }>(
        `/activities/${revisionId}/explore?locale=${encodeURIComponent(locale)}`,
        { method: 'POST', body: { values } },
      )
        .then((res) => {
          if (ticket !== latest.current) return;
          setFailed(false);
          onMove(res);
        })
        .catch(() => {
          if (ticket === latest.current) setFailed(true);
        });
    }, 120);
    return () => clearTimeout(timer);
    // onMove is stable enough: the parent only stores the result.
  }, [values, revisionId, locale]);

  return (
    <div className="explore">
      {explore.parameters.map((p) => (
        <label key={p.name} className="row">
          <span>{p.label}</span>
          <input
            type="range"
            min={p.min}
            max={p.max}
            step={p.step}
            value={values[p.name]}
            aria-valuetext={`${values[p.name]}${p.unit ? ' ' + unitLabel(p.unit, locale) : ''}`}
            onChange={(e) => setValues((v) => ({ ...v, [p.name]: Number(e.target.value) }))}
          />
          <output>
            {values[p.name]} {p.unit ? unitLabel(p.unit, locale) : ''}
          </output>
        </label>
      ))}
      <dl className="readouts" aria-live="polite">
        {explore.readouts.map((r, i) => (
          <div key={i} className="row">
            <dt>{r.label}</dt>
            <dd>
              {readout(r.value, locale)} {r.unit ? unitLabel(r.unit, locale) : ''}
            </dd>
          </div>
        ))}
      </dl>
      {failed && <p className="hint">{t('activity.errorFailed')}</p>}
    </div>
  );
}

/** A readout from the server: a plain number is written the reader's way (F-04), any other text as sent. */
function readout(value: string, locale: string): string {
  return /^-?\d+(\.\d+)?$/.test(value) ? formatNumber(Number(value), locale) : value;
}
