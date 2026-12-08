'use client';

import { useState } from 'react';
import { gridPointAt } from '../lib/activities';
import { useI18n } from './i18n-provider';
import { NumberText } from './math-text';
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
          <span className="chip">
            <NumberText text={item.text} />
          </span>
          <select
            className="input"
            value={placed[item.id] ?? ''}
            disabled={done}
            onChange={(e) => setPlaced((p) => ({ ...p, [item.id]: e.target.value }))}
          >
            <option value="">{t('activity.choose')}</option>
            {config.targets.map((target) => (
              <option key={target.id} value={target.id}>
                <NumberText text={target.text} />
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
    const [x, y] = gridPointAt(
      (e.clientX - box.left) / box.width,
      (e.clientY - box.top) / box.height,
      size,
    ).map(String) as [string, string];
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

type Option = { id: string; text: string };

/** Pick one answer (radio buttons) or several (check boxes). */
export function ChoiceList({
  options,
  multiple,
  busy,
  done,
  onSubmit,
}: {
  options: Option[];
  multiple: boolean;
  busy: boolean;
  done: boolean;
  onSubmit(body: Record<string, unknown>): void;
}) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <form
      className="sort"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(multiple ? { choices: picked } : { choice: picked[0] });
      }}
    >
      <fieldset className="choices" disabled={done}>
        <legend className="visually-hidden">
          {t(multiple ? 'activity.pickSeveral' : 'activity.pickOne')}
        </legend>
        {options.map((o) => (
          <label key={o.id} className="row">
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name="choice"
              value={o.id}
              checked={picked.includes(o.id)}
              onChange={(e) =>
                setPicked((p) =>
                  multiple
                    ? e.target.checked
                      ? [...p, o.id]
                      : p.filter((x) => x !== o.id)
                    : [o.id],
                )
              }
            />
            <span>
              <NumberText text={o.text} />
            </span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" busy={busy} disabled={done || picked.length === 0}>
        {t('activity.check')}
      </Button>
    </form>
  );
}

/** Put items in order with up and down buttons (works with a keyboard and on a phone). */
export function OrderList({
  options,
  busy,
  done,
  onSubmit,
}: {
  options: Option[];
  busy: boolean;
  done: boolean;
  onSubmit(body: Record<string, unknown>): void;
}) {
  const { t } = useI18n();
  const [order, setOrder] = useState(options);
  const move = (i: number, by: -1 | 1) =>
    setOrder((list) => {
      const next = [...list];
      const j = i + by;
      if (j < 0 || j >= next.length) return list;
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  return (
    <form
      className="sort"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ order: order.map((o) => o.id) });
      }}
    >
      <ol className="order">
        {order.map((o, i) => (
          <li key={o.id} className="row">
            <span className="chip">
              <NumberText text={o.text} />
            </span>
            <button
              type="button"
              className="button secondary"
              aria-label={t('activity.moveUp', { item: o.text })}
              disabled={done || i === 0}
              onClick={() => move(i, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              className="button secondary"
              aria-label={t('activity.moveDown', { item: o.text })}
              disabled={done || i === order.length - 1}
              onClick={() => move(i, 1)}
            >
              ↓
            </button>
          </li>
        ))}
      </ol>
      <Button type="submit" busy={busy} disabled={done}>
        {t('activity.check')}
      </Button>
    </form>
  );
}
