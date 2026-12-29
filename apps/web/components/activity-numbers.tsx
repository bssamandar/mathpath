'use client';

import {
  formatNumber,
  expandedFromPlaces,
  fractionOperationTex,
  gridCells,
  placeDigits,
  prettyExpression,
} from '../lib/activities';
import type { MessageKey } from '../lib/i18n';
import { useI18n } from './i18n-provider';
import { MathText } from './math-text';

const PLACES: MessageKey[] = [
  'place.0',
  'place.1',
  'place.2',
  'place.3',
  'place.4',
  'place.5',
  'place.6',
  'place.7',
];

const CLASSES: MessageKey[] = ['place.class.0', 'place.class.1', 'place.class.2'];

const n = (config: Record<string, unknown>, key: string): number => Number(config[key]);

type Place = { place: number; digit: number };

/** The digits in their places: sent as `places` when the number is the answer, else from `number`. */
function placesOf(config: Record<string, unknown>): Place[] {
  if (Array.isArray(config.places)) return config.places as Place[];
  return placeDigits(n(config, 'number'));
}

/** Classes of three places: units, thousands, millions (largest first, only those used). */
function classesOf(places: Place[]): { cls: number; span: number }[] {
  const out: { cls: number; span: number }[] = [];
  for (const p of places) {
    const cls = Math.floor(p.place / 3);
    const last = out[out.length - 1];
    if (last && last.cls === cls) last.span += 1;
    else out.push({ cls, span: 1 });
  }
  return out;
}

/**
 * A number in a place value table (`view: "table"`) or as its expanded form
 * (`view: "expanded"`). Zeros in the middle keep their place. Without `view`
 * an exercise to answer shows the expanded form and anything else the table,
 * as before. `showClasses` adds a row naming the classes (units, thousands,
 * millions). When the number is the answer, the server sends only `places`.
 */
export function PlaceValue({
  config,
  answering = false,
}: {
  config: Record<string, unknown>;
  answering?: boolean;
}) {
  const { t, locale } = useI18n();
  const places = placesOf(config);
  const expanded = expandedFromPlaces(places, locale);
  const view =
    config.view === 'table' || config.view === 'expanded'
      ? config.view
      : answering
        ? 'expanded'
        : 'table';
  if (view === 'expanded') {
    return (
      <p className="expression">
        {expanded}
        {answering ? ' = ?' : ''}
      </p>
    );
  }
  return (
    <figure className="place-figure">
      <table className="place-table" aria-label={t('place.table')}>
        <thead>
          {config.showClasses === true && (
            <tr>
              {classesOf(places).map((c) => (
                <th key={c.cls} scope="colgroup" colSpan={c.span} className="place-class">
                  {t(CLASSES[Math.min(c.cls, 2)]!)}
                </th>
              ))}
            </tr>
          )}
          <tr>
            {places.map((d) => (
              <th key={d.place} scope="col">
                {t(PLACES[Math.min(d.place, 7)]!)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {places.map((d) => (
              <td key={d.place}>{d.digit}</td>
            ))}
          </tr>
        </tbody>
      </table>
      {config.showExpanded === true && !answering && <figcaption>{expanded}</figcaption>}
    </figure>
  );
}

/** "a/b ∘ c/d = ?" in proper fraction notation. */
export function FractionOperation({ config }: { config: Record<string, unknown> }) {
  const tex = fractionOperationTex(
    n(config, 'a'),
    n(config, 'b'),
    n(config, 'c'),
    n(config, 'd'),
    String(config.operation),
  );
  return <MathText block text={`$${tex} = ?$`} />;
}

/** A 10, 100 or 1000 part grid with the filled part shaded. */
export function DecimalGrid({ config }: { config: Record<string, unknown> }) {
  const { t } = useI18n();
  const parts = n(config, 'parts');
  const filled = n(config, 'filled');
  return (
    <Grid
      cells={gridCells(filled, parts)}
      columns={10}
      label={t('activity.grid', { filled, parts })}
    />
  );
}

/** A 10 x 10 grid with `percent` cells shaded. */
export function PercentageGrid({ config }: { config: Record<string, unknown> }) {
  const { t } = useI18n();
  const percent = n(config, 'percent');
  return (
    <Grid
      cells={gridCells(percent, 100)}
      columns={10}
      label={t('activity.grid', { filled: percent, parts: 100 })}
    />
  );
}

function Grid({ cells, columns, label }: { cells: number[]; columns: number; label: string }) {
  const rows = Math.ceil(cells.length / columns);
  const size = Math.min(26, 260 / columns);
  return (
    <figure>
      <svg
        viewBox={`0 0 ${columns * size + 4} ${rows * size + 4}`}
        className="drawing"
        role="img"
        aria-label={label}
      >
        {cells.map((fill, i) => {
          const x = 2 + (i % columns) * size;
          const y = 2 + Math.floor(i / columns) * size;
          return (
            <g key={i}>
              <rect
                x={x}
                y={y}
                width={size}
                height={size}
                fill="var(--color-surface, #fff)"
                stroke="currentColor"
                strokeWidth="0.7"
              />
              {fill > 0 && (
                <rect
                  x={x}
                  y={y}
                  width={size * fill}
                  height={size}
                  fill="var(--color-accent, #c0392b)"
                  opacity="0.85"
                />
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** The expression the learner has to work out, as text. */
export function StepSolver({ config }: { config: Record<string, unknown> }) {
  return (
    <p className="expression" lang="und">
      {prettyExpression(String(config.expression))} = ?
    </p>
  );
}

/** Bars that stand for the values; the learner works out the level they would even out to. */
export function AverageBalance({ config }: { config: Record<string, unknown> }) {
  const { t, locale } = useI18n();
  const values = (config.values as number[]).map(Number);
  const top = Math.max(...values, 1);
  const w = 260 / values.length;
  return (
    <figure>
      <svg
        viewBox="0 0 300 160"
        className="drawing"
        role="img"
        aria-label={t('activity.bars', {
          values: values.map((v) => formatNumber(v, locale)).join('; '),
        })}
      >
        {values.map((v, i) => (
          <g key={i}>
            <rect
              x={20 + i * w + 4}
              y={140 - (v / top) * 110}
              width={Math.max(w - 8, 4)}
              height={(v / top) * 110}
              fill="var(--color-accent-soft, #cfe8ff)"
              stroke="currentColor"
            />
            <text
              x={20 + i * w + w / 2}
              y={154}
              textAnchor="middle"
              fontSize="11"
              fill="currentColor"
            >
              {formatNumber(v, locale)}
            </text>
          </g>
        ))}
        <line x1="20" x2="280" y1="140" y2="140" stroke="currentColor" />
      </svg>
    </figure>
  );
}
