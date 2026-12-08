'use client';

import { useState } from 'react';
import { useI18n } from './i18n-provider';
import { Button } from './ui';

interface Props<C> {
  config: C;
  busy: boolean;
  done: boolean;
  onSubmit(body: Record<string, unknown>): void;
}

/** Sort items into groups: one list box per item, so it works with a keyboard and on a phone. */
export function DragDrop({
  config,
  busy,
  done,
  onSubmit,
}: Props<{ items: { id: string; text: string }[]; targets: { id: string; text: string }[] }>) {
  const { t } = useI18n();
  const [placed, setPlaced] = useState<Record<string, string>>({});
  const complete = config.items.every((i) => placed[i.id]);
  return (
    <form
      className="sort"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ placements: placed });
      }}
    >
      {config.items.map((item) => (
        <label key={item.id} className="row">
          <span className="chip">{item.text}</span>
          <select
            className="input"
            value={placed[item.id] ?? ''}
            disabled={done}
            onChange={(e) => setPlaced((p) => ({ ...p, [item.id]: e.target.value }))}
          >
            <option value="">{t('activity.choose')}</option>
            {config.targets.map((target) => (
              <option key={target.id} value={target.id}>
                {target.text}
              </option>
            ))}
          </select>
        </label>
      ))}
      <Button type="submit" busy={busy} disabled={done || !complete}>
        {t('activity.check')}
      </Button>
    </form>
  );
}

/** Match each left text with one right text; a right text can be used once. */
export function MatchingPairs({
  config,
  busy,
  done,
  onSubmit,
}: Props<{ lefts: string[]; rights: string[] }>) {
  const { t } = useI18n();
  const [chosen, setChosen] = useState<(number | null)[]>(config.lefts.map(() => null));
  const used = new Set(chosen.filter((c): c is number => c !== null));
  const complete = chosen.every((c) => c !== null);
  return (
    <form
      className="sort"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ pairs: chosen.map((c, left) => [left, c]) });
      }}
    >
      {config.lefts.map((left, i) => (
        <label key={i} className="row">
          <span className="chip">{left}</span>
          <select
            className="input"
            value={chosen[i] ?? ''}
            disabled={done}
            onChange={(e) =>
              setChosen((c) =>
                c.map((v, k) =>
                  k === i ? (e.target.value === '' ? null : Number(e.target.value)) : v,
                ),
              )
            }
          >
            <option value="">{t('activity.choose')}</option>
            {config.rights.map((right, r) => (
              <option key={r} value={r} disabled={used.has(r) && chosen[i] !== r}>
                {right}
              </option>
            ))}
          </select>
        </label>
      ))}
      <Button type="submit" busy={busy} disabled={done || !complete}>
        {t('activity.check')}
      </Button>
    </form>
  );
}

const STEP = 0.5;
const CELL = 24;

/**
 * Make a figure by tapping the grid (points snap to half units) or typing
 * the coordinates. The server checks the shape by its properties.
 */
export function Construct({
  config,
  busy,
  done,
  onSubmit,
}: Props<{ shape: string; pointCount: number; grid: number }>) {
  const { t } = useI18n();
  const [points, setPoints] = useState<[string, string][]>(
    Array.from({ length: config.pointCount }, () => ['', '']),
  );
  const size = config.grid;
  const parsed = points.map(
    ([x, y]) => [Number(x.replace(',', '.')), Number(y.replace(',', '.'))] as const,
  );
  const set = points.map(
    ([x, y]) =>
      x.trim() !== '' &&
      y.trim() !== '' &&
      Number.isFinite(Number(x.replace(',', '.'))) &&
      Number.isFinite(Number(y.replace(',', '.'))),
  );
  const complete = set.every(Boolean);
  const place = (e: React.MouseEvent<SVGSVGElement>) => {
    if (done) return;
    const box = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - box.left) / box.width) * (size * CELL + 2 * CELL) - CELL;
    const sy = ((e.clientY - box.top) / box.height) * (size * CELL + 2 * CELL) - CELL;
    const snap = (v: number) =>
      String(Math.max(0, Math.min(size, Math.round(v / CELL / STEP) * STEP)));
    const x = snap(sx);
    const y = String(size - Number(snap(size * CELL - sy)));
    const next = set.findIndex((s) => !s);
    if (next === -1) return;
    setPoints((p) => p.map((pt, i) => (i === next ? [x, y] : pt)));
  };
  const px = (v: number) => CELL + v * CELL;
  const py = (v: number) => CELL + (size - v) * CELL;
  const drawn = parsed.filter((_, i) => set[i]);
  return (
    <form
      className="sort"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ points: parsed.map(([x, y]) => [x, y]) });
      }}
    >
      <p className="hint">
        {t('activity.construct', {
          count: config.pointCount,
          shape: t(
            `activity.shape.${config.shape as 'triangle' | 'rhombus' | 'parallelogram' | 'trapezoid'}`,
          ),
        })}
      </p>
      <svg
        viewBox={`0 0 ${size * CELL + 2 * CELL} ${size * CELL + 2 * CELL}`}
        className="drawing"
        role="img"
        aria-label={t('activity.grid2', { size })}
        onClick={place}
        style={{ touchAction: 'manipulation', cursor: done ? 'default' : 'crosshair' }}
      >
        {Array.from({ length: size + 1 }, (_, i) => (
          <g key={i} stroke="var(--color-border)" strokeWidth="0.6">
            <line x1={px(i)} x2={px(i)} y1={py(0)} y2={py(size)} />
            <line x1={px(0)} x2={px(size)} y1={py(i)} y2={py(i)} />
          </g>
        ))}
        {drawn.length >= 3 && (
          <polygon
            points={drawn.map(([x, y]) => `${px(x)},${py(y)}`).join(' ')}
            fill="var(--color-accent-soft, #cfe8ff)"
            fillOpacity="0.6"
            stroke="currentColor"
            strokeWidth="2"
          />
        )}
        {drawn.map(([x, y], i) => (
          <circle key={i} cx={px(x)} cy={py(y)} r="5" fill="var(--color-accent, #c0392b)" />
        ))}
      </svg>
      {points.map(([x, y], i) => (
        <div key={i} className="row">
          <span>{t('activity.point', { n: i + 1 })}</span>
          {[x, y].map((v, axis) => (
            <input
              key={axis}
              className="input"
              style={{ width: '5rem' }}
              inputMode="decimal"
              aria-label={`${t('activity.point', { n: i + 1 })} ${axis === 0 ? 'x' : 'y'}`}
              value={v}
              disabled={done}
              onChange={(e) =>
                setPoints((p) =>
                  p.map((pt, k) =>
                    k === i ? (axis === 0 ? [e.target.value, pt[1]] : [pt[0], e.target.value]) : pt,
                  ),
                )
              }
            />
          ))}
        </div>
      ))}
      <div className="row">
        <Button
          type="button"
          variant="secondary"
          disabled={done}
          onClick={() => setPoints(points.map(() => ['', '']))}
        >
          {t('activity.reset')}
        </Button>
        <Button type="submit" busy={busy} disabled={done || !complete}>
          {t('activity.check')}
        </Button>
      </div>
    </form>
  );
}
