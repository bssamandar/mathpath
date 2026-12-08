'use client';

import {
  anglePair,
  axisTicks,
  fillFraction,
  labelledTop,
  niceMax,
  outward,
  pickLabel,
  polygonCorners,
  scaleTo,
  valueLabelLayout,
} from '../lib/activity-data';
import { formatNumber, unitLabel } from '../lib/activities';
import { rayEnd } from '../lib/activity-geometry';
import type { MessageKey } from '../lib/i18n';
import { useI18n } from './i18n-provider';

type Config = Record<string, unknown>;
type Label = Record<string, string>;
const COLOURS = ['#2a6fdb', '#d9822b', '#2f9e6e', '#b1459a', '#6b7280', '#c0392b'];

/** Bar, line or picture chart of a few categories. The question is in the prompt. */
export function DataChart({ config }: { config: Config }) {
  const { t, locale } = useI18n();
  const fmt = (v: number) => formatNumber(v, locale);
  const cats = config.categories as { label: Label; value: number }[];
  const kind = String(config.chart);
  const icon = Number(config.iconValue ?? 1);
  const labelled = config.showValueLabels === true;
  const most = Math.max(...cats.map((c) => c.value));
  const top = labelled ? labelledTop(most) : niceMax(most);
  const W = 300;
  const H = 190;
  const [x0, y0, plotW, plotH] = [34, 14, W - 44, H - 52];
  const slot = plotW / cats.length;
  const yOf = (v: number) => y0 + plotH - scaleTo(v, 0, top, plotH);
  const names = cats.map((c) => pickLabel(c.label, locale));
  const valueTexts = cats.map((c) => fmt(c.value));
  const labels =
    labelled && kind !== 'pictogram'
      ? valueLabelLayout(
          valueTexts,
          cats.map((_, i) => x0 + i * slot + slot / 2),
          cats.map((c) => yOf(c.value)),
          slot,
        )
      : [];
  const labelTop = Math.min(0, ...labels.map((l) => l.y - l.size));
  return (
    <figure>
      <svg
        viewBox={`0 ${labelTop} ${W} ${H - labelTop}`}
        className="drawing"
        role="img"
        aria-label={t('activity.chart', {
          kind: t(`activity.chart.${kind}` as MessageKey),
          values: cats.map((c, i) => `${names[i]} ${fmt(c.value)}`).join(', '),
        })}
      >
        {kind !== 'pictogram' &&
          axisTicks(top).map((v) => (
            <g key={v}>
              <line
                x1={x0}
                x2={x0 + plotW}
                y1={yOf(v)}
                y2={yOf(v)}
                stroke="var(--color-border)"
                strokeWidth="0.5"
              />
              <text x={x0 - 4} y={yOf(v) + 3} fontSize="9" textAnchor="end" fill="currentColor">
                {fmt(v)}
              </text>
            </g>
          ))}
        {kind === 'bar' &&
          cats.map((c, i) => (
            <rect
              key={i}
              x={x0 + i * slot + slot * 0.18}
              y={yOf(c.value)}
              width={slot * 0.64}
              height={y0 + plotH - yOf(c.value)}
              fill={COLOURS[i % COLOURS.length]}
              fillOpacity="0.55"
              stroke="currentColor"
            />
          ))}
        {kind === 'line' && (
          <>
            <polyline
              fill="none"
              stroke={COLOURS[0]}
              strokeWidth="2"
              points={cats.map((c, i) => `${x0 + i * slot + slot / 2},${yOf(c.value)}`).join(' ')}
            />
            {cats.map((c, i) => (
              <circle
                key={i}
                cx={x0 + i * slot + slot / 2}
                cy={yOf(c.value)}
                r="3.5"
                fill={COLOURS[0]}
              />
            ))}
          </>
        )}
        {kind === 'pictogram' &&
          cats.map((c, i) => {
            const count = Math.round(c.value / icon);
            const rowH = plotH / cats.length;
            return (
              <g key={i}>
                {Array.from({ length: count }, (_, k) => (
                  <circle
                    key={k}
                    cx={x0 + 8 + k * 11}
                    cy={y0 + i * rowH + rowH / 2}
                    r="4.5"
                    fill={COLOURS[i % COLOURS.length]}
                    fillOpacity="0.7"
                  />
                ))}
              </g>
            );
          })}
        {kind === 'pictogram' ? (
          <>
            {cats.map((_, i) => (
              <text
                key={i}
                x={2}
                y={y0 + (i + 0.5) * (plotH / cats.length) + 3}
                fontSize="9"
                fill="currentColor"
              >
                {names[i]}
              </text>
            ))}
            <text x={W - 6} y={H - 6} fontSize="9" textAnchor="end" fill="currentColor">
              {t('activity.chart.icon', { value: fmt(icon) })}
            </text>
          </>
        ) : (
          cats.map((_, i) => (
            <text
              key={i}
              x={x0 + i * slot + slot / 2}
              y={H - 22}
              fontSize="9"
              textAnchor="middle"
              fill="currentColor"
            >
              {names[i]}
            </text>
          ))
        )}
        {labels.map((l, i) => (
          <text
            key={`v${i}`}
            x={l.x}
            y={l.y}
            fontSize={l.size}
            textAnchor="middle"
            fontWeight="600"
            fill="currentColor"
            className="value-label"
            aria-hidden="true"
          >
            {valueTexts[i]}
          </text>
        ))}
        {kind === 'pictogram' && (
          <line
            x1={x0 - 4}
            x2={x0 - 4}
            y1={y0}
            y2={y0 + plotH}
            stroke="currentColor"
            strokeWidth="0.5"
          />
        )}
        {kind !== 'pictogram' && (
          <line x1={x0} x2={x0} y1={y0} y2={y0 + plotH} stroke="currentColor" />
        )}
        {kind !== 'pictogram' && (
          <line x1={x0} x2={x0 + plotW} y1={y0 + plotH} y2={y0 + plotH} stroke="currentColor" />
        )}
      </svg>
    </figure>
  );
}

/** A coordinate plane with labelled points. */
export function CoordinatePlot({ config }: { config: Config }) {
  const { t, locale } = useI18n();
  const fmt = (v: number) => formatNumber(v, locale);
  const [xMin, xMax, yMin, yMax] = ['xMin', 'xMax', 'yMin', 'yMax'].map((k) => Number(config[k]));
  const points = config.points as { label: string; x: number; y: number }[];
  const unit = Math.min(260 / (xMax! - xMin!), 220 / (yMax! - yMin!));
  const W = (xMax! - xMin!) * unit + 40;
  const H = (yMax! - yMin!) * unit + 30;
  const px = (x: number) => 20 + (x - xMin!) * unit;
  const py = (y: number) => 10 + (yMax! - y) * unit;
  const ticksX = Array.from({ length: xMax! - xMin! + 1 }, (_, i) => xMin! + i);
  const ticksY = Array.from({ length: yMax! - yMin! + 1 }, (_, i) => yMin! + i);
  const step = (n: number) => (n > 12 ? 2 : 1);
  const spots = points.map((p) => `${p.label} (${fmt(p.x)}; ${fmt(p.y)})`);
  return (
    <figure>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="drawing"
        role="img"
        aria-label={t('activity.plot', { points: points.map((p) => p.label).join(', ') })}
      >
        <desc>{spots.join(', ')}</desc>
        {config.showGrid === true && (
          <g stroke="var(--color-border)" strokeWidth="0.5">
            {ticksX.map((x) => (
              <line key={`x${x}`} x1={px(x)} x2={px(x)} y1={py(yMax!)} y2={py(yMin!)} />
            ))}
            {ticksY.map((y) => (
              <line key={`y${y}`} x1={px(xMin!)} x2={px(xMax!)} y1={py(y)} y2={py(y)} />
            ))}
          </g>
        )}
        <line
          x1={px(Math.max(xMin!, Math.min(0, xMax!)) * 0 + xMin!)}
          x2={px(xMax!)}
          y1={py(Math.min(Math.max(0, yMin!), yMax!))}
          y2={py(Math.min(Math.max(0, yMin!), yMax!))}
          stroke="currentColor"
        />
        <line
          y1={py(yMin!)}
          y2={py(yMax!)}
          x1={px(Math.min(Math.max(0, xMin!), xMax!))}
          x2={px(Math.min(Math.max(0, xMin!), xMax!))}
          stroke="currentColor"
        />
        {ticksX
          .filter((x) => x % step(ticksX.length) === 0 && x !== 0)
          .map((x) => (
            <text
              key={`tx${x}`}
              x={px(x)}
              y={py(Math.min(Math.max(0, yMin!), yMax!)) + 10}
              fontSize="8"
              textAnchor="middle"
              fill="currentColor"
            >
              {x}
            </text>
          ))}
        {ticksY
          .filter((y) => y % step(ticksY.length) === 0 && y !== 0)
          .map((y) => (
            <text
              key={`ty${y}`}
              x={px(Math.min(Math.max(0, xMin!), xMax!)) - 4}
              y={py(y) + 3}
              fontSize="8"
              textAnchor="end"
              fill="currentColor"
            >
              {y}
            </text>
          ))}
        {config.connect === true && (
          <polygon
            points={points.map((p) => `${px(p.x)},${py(p.y)}`).join(' ')}
            fill={COLOURS[0]}
            fillOpacity="0.15"
            stroke={COLOURS[0]}
            strokeWidth="1.5"
          />
        )}
        {points.map((p) => (
          <g key={p.label}>
            <circle cx={px(p.x)} cy={py(p.y)} r="3.5" fill={COLOURS[5]} />
            <text
              x={px(p.x) + 5}
              y={py(p.y) - 5}
              fontSize="11"
              fontWeight="600"
              fill="currentColor"
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

/** Two angles that share a vertex, one known and one to find. */
export function AngleRelationships({ config }: { config: Config }) {
  const { t, locale } = useI18n();
  const fmt = (v: number) => formatNumber(v, locale);
  const angle = Number(config.angle);
  const pair = anglePair(String(config.relation), angle);
  const o = { x: 150, y: 100 };
  const arc = (from: number, to: number, r: number) => {
    const a = rayEnd(o, from, r);
    const b = rayEnd(o, to, r);
    return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 0 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
  };
  const mid = (r: [number, number]) => (r[0] + r[1]) / 2;
  const kLabel = rayEnd(o, mid(pair.known), 44);
  const uLabel = rayEnd(o, mid(pair.unknown), 44);
  return (
    <figure>
      <svg
        viewBox="0 0 300 200"
        className="drawing"
        role="img"
        aria-label={t(
          config.showMeasure === true ? 'activity.anglePair' : 'activity.anglePair.plain',
          {
            relation: t(`activity.relation.${String(config.relation)}` as MessageKey),
            angle: fmt(angle),
          },
        )}
      >
        {pair.rays.map((deg) => {
          const e = rayEnd(o, deg, 110);
          return (
            <line
              key={deg}
              x1={o.x}
              y1={o.y}
              x2={e.x}
              y2={e.y}
              stroke="currentColor"
              strokeWidth="2"
            />
          );
        })}
        {pair.right && (
          <polyline
            fill="none"
            stroke="currentColor"
            points={`${o.x + 14},${o.y} ${o.x + 14},${o.y - 14} ${o.x},${o.y - 14}`}
          />
        )}
        <path
          d={arc(pair.known[0], pair.known[1], 28)}
          fill="none"
          stroke={COLOURS[0]}
          strokeWidth="2"
        />
        <path
          d={arc(pair.unknown[0], pair.unknown[1], 36)}
          fill="none"
          stroke={COLOURS[5]}
          strokeWidth="2"
          strokeDasharray="4 3"
        />
        <text x={kLabel.x} y={kLabel.y} fontSize="12" textAnchor="middle" fill={COLOURS[0]}>
          {config.showMeasure === true ? `${fmt(angle)}°` : '·'}
        </text>
        <text
          x={uLabel.x}
          y={uLabel.y}
          fontSize="14"
          fontWeight="700"
          textAnchor="middle"
          fill={COLOURS[5]}
        >
          ?
        </text>
      </svg>
    </figure>
  );
}

/** A polygon with its angles named; one is a question mark when it is the one to find. */
export function PolygonAngles({ config }: { config: Config }) {
  const { t, locale } = useI18n();
  const fmt = (v: number) => formatNumber(v, locale);
  const sides = Number(config.sides);
  const kind = String(config.kind);
  const known = (config.knownAngles as number[] | undefined) ?? [];
  const c = { x: 150, y: 100 };
  const corners = polygonCorners(sides, 78, c.x, c.y);
  const labels = corners.map((_, i) =>
    kind === 'missing'
      ? i < known.length
        ? `${fmt(known[i]!)}°`
        : '?'
      : kind === 'regular'
        ? '?'
        : '',
  );
  return (
    <figure>
      <svg
        viewBox="0 0 300 200"
        className="drawing"
        role="img"
        aria-label={t(`activity.polygon.${kind}` as MessageKey, {
          sides,
          angles: known.map(fmt).join(', '),
        })}
      >
        <polygon
          points={corners.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')}
          fill={COLOURS[0]}
          fillOpacity="0.15"
          stroke="currentColor"
          strokeWidth="2"
        />
        {corners.map((p, i) => {
          const l = outward(p, c.x, c.y, 16);
          return (
            <text
              key={i}
              x={l.x}
              y={l.y + 4}
              fontSize="12"
              fontWeight={labels[i] === '?' ? 700 : 400}
              textAnchor="middle"
              fill={labels[i] === '?' ? COLOURS[5] : 'currentColor'}
            >
              {labels[i]}
            </text>
          );
        })}
      </svg>
    </figure>
  );
}

/** "From" and "to" with the scale between them. The answer is worked out on the server. */
export function UnitConversion({ config }: { config: Config }) {
  const { t, locale } = useI18n();
  const fmt = (v: number) => formatNumber(v, locale);
  const value = Number(config.value);
  const [from, to] = [unitLabel(String(config.from), locale), unitLabel(String(config.to), locale)];
  return (
    <figure>
      <svg
        viewBox="0 0 300 90"
        className="drawing"
        role="img"
        aria-label={t('activity.convert', { value: fmt(value), from, to })}
      >
        <rect
          x="8"
          y="20"
          width="110"
          height="46"
          rx="8"
          fill={COLOURS[0]}
          fillOpacity="0.15"
          stroke="currentColor"
        />
        <text x="63" y="49" fontSize="16" textAnchor="middle" fill="currentColor">
          {fmt(value)} {from}
        </text>
        <line
          x1="128"
          x2="170"
          y1="43"
          y2="43"
          stroke="currentColor"
          strokeWidth="2"
          markerEnd="url(#arrow)"
        />
        <defs>
          <marker
            id="arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
          </marker>
        </defs>
        <rect
          x="182"
          y="20"
          width="110"
          height="46"
          rx="8"
          fill="none"
          stroke={COLOURS[5]}
          strokeDasharray="4 3"
        />
        <text x="237" y="49" fontSize="16" textAnchor="middle" fill={COLOURS[5]}>
          ? {to}
        </text>
      </svg>
    </figure>
  );
}

/** A two-column table of quantity and total; an empty cell is the one to find. */
export function RateTable({ config }: { config: Config }) {
  const { t, locale } = useI18n();
  const fmt = (v: number) => formatNumber(v, locale);
  const rows = config.rows as { quantity: number; total: number | null }[];
  const q = pickLabel(config.quantityLabel as Label, locale);
  const tot = pickLabel(config.totalLabel as Label, locale);
  return (
    <figure>
      <table className="place-table" aria-label={t('activity.rates', { quantity: q, total: tot })}>
        <thead>
          <tr>
            <th scope="col">{q}</th>
            <th scope="col">{tot}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>{fmt(r.quantity)}</td>
              <td>{r.total === null ? '?' : fmt(r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** A measuring container with a scale and the liquid level. */
export function LiquidVolume({ config }: { config: Config }) {
  const { t, locale } = useI18n();
  const fmt = (v: number) => formatNumber(v, locale);
  const [capacity, filled, ticks] = [
    Number(config.capacity),
    Number(config.filled),
    Number(config.ticks),
  ];
  const unit = unitLabel(String(config.unit), locale);
  const beaker = config.shape === 'beaker';
  const [x, y, w, h] = [100, 14, 80, 160];
  // In answer mode the server sends the level as a share of the vessel, not the amount.
  const level =
    config.level !== undefined
      ? Math.max(0, Math.min(1, Number(config.level)))
      : fillFraction(filled, capacity);
  const top = y + h - h * level;
  return (
    <figure>
      <svg
        viewBox="0 0 300 190"
        className="drawing"
        role="img"
        aria-label={t('activity.liquid', { capacity: fmt(capacity), unit, ticks })}
      >
        <rect x={x} y={top} width={w} height={y + h - top} fill={COLOURS[0]} fillOpacity="0.4" />
        <path
          d={
            beaker
              ? `M ${x - 6} ${y} L ${x} ${y + 8} L ${x} ${y + h} L ${x + w} ${y + h} L ${x + w} ${y + 8} L ${x + w + 6} ${y}`
              : `M ${x} ${y} L ${x} ${y + h} L ${x + w} ${y + h} L ${x + w} ${y}`
          }
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const ty = y + h - (h * i) / ticks;
          return (
            <g key={i}>
              <line
                x1={x + w - (i % 5 === 0 ? 16 : 9)}
                x2={x + w}
                y1={ty}
                y2={ty}
                stroke="currentColor"
              />
              {(i % 5 === 0 || ticks <= 10) && (
                <text x={x + w + 6} y={ty + 3} fontSize="9" fill="currentColor">
                  {fmt((capacity * i) / ticks)} {i === ticks ? unit : ''}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
