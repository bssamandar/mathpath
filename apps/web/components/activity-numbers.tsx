'use client';

import {
  expandedForm,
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

const n = (config: Record<string, unknown>, key: string): number => Number(config[key]);

/** A number in a place value table, with its expanded form when asked. */
export function PlaceValue({
  config,
  answering = false,
}: {
  config: Record<string, unknown>;
  answering?: boolean;
}) {
  const { t } = useI18n();
  // To be written as one number: only the expanded form is shown, never the digits.
  if (answering) {
    return <p className="expression">{expandedForm(n(config, 'number'))} = ?</p>;
  }
  const digits = placeDigits(n(config, 'number'));
  return (
    <figure>
      <table className="place-table">
        <thead>
          <tr>
            {digits.map((d) => (
              <th key={d.place} scope="col">
                {t(PLACES[Math.min(d.place, 7)]!)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {digits.map((d) => (
              <td key={d.place}>{d.digit}</td>
            ))}
          </tr>
        </tbody>
      </table>
      {config.showExpanded === true && <figcaption>{expandedForm(n(config, 'number'))}</figcaption>}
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
  const { t } = useI18n();
  const values = (config.values as number[]).map(Number);
  const top = Math.max(...values, 1);
  const w = 260 / values.length;
  return (
    <figure>
      <svg
        viewBox="0 0 300 160"
        className="drawing"
        role="img"
        aria-label={t('activity.bars', { values: values.join(', ') })}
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
              {v}
            </text>
          </g>
        ))}
        <line x1="20" x2="280" y1="140" y2="140" stroke="currentColor" />
      </svg>
    </figure>
  );
}
