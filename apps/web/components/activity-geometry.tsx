'use client';

import { useState } from 'react';
import {
  arcPath,
  boxCubes,
  compositeShape,
  fit,
  iso,
  paintOrder,
  protractorTicks,
  quadPoints,
  rayEnd,
  viewCells,
  type Pt,
} from '../lib/activity-geometry';
import { formatNumber, unitLabel } from '../lib/activities';
import { useI18n } from './i18n-provider';

type Config = Record<string, unknown>;
const n = (c: Config, k: string): number => Number(c[k]);
const pts = (list: readonly Pt[]) =>
  list.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
const FILL = 'var(--color-accent-soft, #cfe8ff)';
const STRONG = 'var(--color-accent, #c0392b)';

/** A rectangle with a triangle on top, or with one cut out of it. */
export function CompositeArea({ config }: { config: Config }) {
  const { t, locale } = useI18n();
  const [w, h, th] = [
    n(config, 'rectangleWidth'),
    n(config, 'rectangleHeight'),
    n(config, 'triangleHeight'),
  ];
  const unit = unitLabel(String(config.unit), locale);
  const cutout = config.layout === 'cutout';
  const shape = compositeShape(w, h, th, cutout ? 'cutout' : 'attached');
  const all = [...shape.outline, { x: 0, y: 0 }, { x: w, y: h }];
  const f = fit(all, 300, 220);
  const o = shape.outline.map(f.map);
  const label = t('activity.composite', {
    w,
    h,
    th,
    unit,
    layout: t(cutout ? 'activity.cutout' : 'activity.attached'),
  });
  return (
    <figure>
      <svg viewBox="0 0 300 220" className="drawing" role="img" aria-label={label}>
        <polygon points={pts(o)} fill={FILL} stroke="currentColor" strokeWidth="2" />
        {shape.cut && (
          <polygon
            points={pts(shape.cut.map(f.map))}
            fill="var(--color-surface, #fff)"
            stroke="currentColor"
            strokeDasharray="5 3"
            strokeWidth="2"
          />
        )}
        <text
          x={(o[0]!.x + o[1]!.x) / 2}
          y={o[0]!.y + 16}
          textAnchor="middle"
          fontSize="12"
          fill="currentColor"
        >
          {w} {unit}
        </text>
        <text x={o[1]!.x + 4} y={(o[1]!.y + o[2]!.y) / 2} fontSize="12" fill="currentColor">
          {h} {unit}
        </text>
        <line
          x1={o[3]!.x}
          y1={o[3]!.y}
          x2={o[3]!.x}
          y2={f.map({ x: w / 2, y: h }).y}
          stroke="currentColor"
          strokeDasharray="4 3"
        />
        <text
          x={o[3]!.x + 4}
          y={(o[3]!.y + f.map({ x: w / 2, y: h }).y) / 2}
          fontSize="12"
          fill="currentColor"
        >
          {th} {unit}
        </text>
      </svg>
    </figure>
  );
}

/** Parallelogram, rhombus or trapezoid with its height marked. */
export function QuadrilateralExplorer({ config }: { config: Config }) {
  const { t, locale } = useI18n();
  const shape = config.shape as 'parallelogram' | 'rhombus' | 'trapezoid';
  const [base, height, offset] = [n(config, 'base'), n(config, 'height'), n(config, 'offset')];
  const top = config.topBase === undefined ? undefined : n(config, 'topBase');
  const raw = quadPoints(shape, base, height, offset, top);
  const f = fit(raw, 300, 200);
  const p = raw.map(f.map);
  const foot = f.map({ x: offset, y: 0 });
  return (
    <figure>
      <svg
        viewBox="0 0 300 200"
        className="drawing"
        role="img"
        aria-label={t('activity.quad', { shape: t(`activity.shape.${shape}`), base, height })}
      >
        <polygon points={pts(p)} fill={FILL} stroke="currentColor" strokeWidth="2" />
        <line
          x1={p[3]!.x}
          y1={p[3]!.y}
          x2={foot.x}
          y2={foot.y}
          stroke="currentColor"
          strokeDasharray="4 3"
        />
        <text
          x={(p[0]!.x + p[1]!.x) / 2}
          y={p[0]!.y + 16}
          textAnchor="middle"
          fontSize="12"
          fill="currentColor"
        >
          {formatNumber(base, locale)}
        </text>
        <text x={foot.x + 4} y={(p[3]!.y + foot.y) / 2} fontSize="12" fill="currentColor">
          {formatNumber(height, locale)}
        </text>
        {top !== undefined && (
          <text
            x={(p[2]!.x + p[3]!.x) / 2}
            y={p[2]!.y - 6}
            textAnchor="middle"
            fontSize="12"
            fill="currentColor"
          >
            {top}
          </text>
        )}
      </svg>
    </figure>
  );
}

const COLOURS = ['#4f9d8f', '#d99f45', '#7a6bb0'];

/** Bars cut into the parts of a ratio; each part is worth `unitValue`. */
export function RatioBar({ config }: { config: Config }) {
  const { t } = useI18n();
  const parts = (config.parts as number[]).map(Number);
  const unit = n(config, 'unitValue');
  const total = parts.reduce((s, x) => s + x, 0);
  let x = 10;
  return (
    <figure>
      <svg
        viewBox="0 0 300 110"
        className="drawing"
        role="img"
        aria-label={t('activity.ratio', { parts: parts.join(' : '), unit })}
      >
        {parts.map((part, i) => {
          const width = (280 * part) / total;
          const start = x;
          x += width;
          return (
            <g key={i}>
              <rect
                x={start}
                y="25"
                width={width}
                height="40"
                fill={COLOURS[i]}
                fillOpacity="0.35"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              {Array.from({ length: part - 1 }, (_, k) => (
                <line
                  key={k}
                  x1={start + ((k + 1) * width) / part}
                  x2={start + ((k + 1) * width) / part}
                  y1="25"
                  y2="65"
                  stroke="currentColor"
                  strokeWidth="0.7"
                />
              ))}
              <text
                x={start + width / 2}
                y="88"
                textAnchor="middle"
                fontSize="13"
                fill="currentColor"
              >
                {part}
              </text>
            </g>
          );
        })}
        <text x="150" y="16" textAnchor="middle" fontSize="11" fill="currentColor">
          1 = {unit}
        </text>
      </svg>
    </figure>
  );
}

/**
 * Two rays and the angle between them. In `answer` mode the measure is never
 * written (that is the answer); in `explore` mode a slider moves the ray.
 */
export function AngleExplorer({
  config,
  mode,
  protractor = false,
}: {
  config: Config;
  mode: 'explore' | 'answer' | 'display';
  protractor?: boolean;
}) {
  const { t } = useI18n();
  // In answer mode the server sends the ray's direction, not the measure.
  const ray = config.ray as [number, number] | undefined;
  const start = ray
    ? Math.round(((Math.atan2(ray[1], ray[0]) * 180) / Math.PI) * 1e3) / 1e3
    : n(config, 'angle');
  const [angle, setAngle] = useState(start);
  const exploring = mode === 'explore';
  const shown = exploring ? angle : start;
  const o: Pt = protractor ? { x: 150, y: 140 } : { x: 60, y: 130 };
  const len = protractor ? 110 : 190;
  const end = rayEnd(o, shown, len);
  // The author's flag holds in every mode (an angle to estimate while exploring stays unwritten);
  // in answer mode the measure is never written.
  const showMeasure = config.showMeasure === true && mode !== 'answer';
  return (
    <figure>
      <svg
        viewBox="0 0 300 160"
        className="drawing"
        role="img"
        // the screen reader text gives the measure only when the drawing writes it
        aria-label={t(showMeasure ? 'activity.angle' : 'activity.angleAnswer', { angle: shown })}
      >
        {protractor && (
          <g>
            <path
              d={`M ${o.x - 120} ${o.y} A 120 120 0 0 1 ${o.x + 120} ${o.y} Z`}
              fill={FILL}
              fillOpacity="0.4"
              stroke="currentColor"
            />
            {protractorTicks().map((k) => {
              const a = rayEnd(o, k.degrees, 120);
              const b = rayEnd(o, k.degrees, k.long ? 108 : 114);
              const l = rayEnd(o, k.degrees, 97);
              return (
                <g key={k.degrees}>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="currentColor"
                    strokeWidth={k.long ? 1 : 0.5}
                  />
                  {k.label && (
                    <text x={l.x} y={l.y + 3} textAnchor="middle" fontSize="9" fill="currentColor">
                      {k.degrees}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}
        <line x1={o.x} y1={o.y} x2={o.x + len} y2={o.y} stroke="currentColor" strokeWidth="2" />
        <line x1={o.x} y1={o.y} x2={end.x} y2={end.y} stroke={STRONG} strokeWidth="2.5" />
        {!protractor && <path d={arcPath(o, shown, 34)} fill="none" stroke="currentColor" />}
        {showMeasure && (
          <text x={o.x + 42} y={o.y - 8} fontSize="13" fill="currentColor">
            {Math.round(shown)}°
          </text>
        )}
      </svg>
      {exploring && (
        <input
          type="range"
          min={0}
          max={protractor ? 179 : 180}
          value={angle}
          aria-label={t('activity.angleSlider')}
          onChange={(e) => setAngle(Number(e.target.value))}
        />
      )}
    </figure>
  );
}

const SIZE = 22;

/** Unit cubes drawn isometrically. */
function IsoCubes({
  cubes,
  label,
}: {
  cubes: readonly (readonly [number, number, number])[];
  label: string;
}) {
  const ordered = paintOrder(cubes);
  const corners = ordered.flatMap(([x, y, z]) => [
    iso(x, y, z, SIZE),
    iso(x + 1, y + 1, z + 1, SIZE),
    iso(x + 1, y, z, SIZE),
    iso(x, y + 1, z, SIZE),
  ]);
  const [minX, maxX] = [Math.min(...corners.map((c) => c.x)), Math.max(...corners.map((c) => c.x))];
  const [minY, maxY] = [Math.min(...corners.map((c) => c.y)), Math.max(...corners.map((c) => c.y))];
  const w = maxX - minX + 8;
  const h = maxY - minY + 8;
  return (
    <svg
      viewBox={`${minX - 4} ${minY - 4} ${w} ${h}`}
      className="drawing"
      role="img"
      aria-label={label}
    >
      {ordered.map(([x, y, z]) => {
        const p = (dx: number, dy: number, dz: number) => iso(x + dx, y + dy, z + dz, SIZE);
        return (
          <g key={`${x}-${y}-${z}`} stroke="currentColor" strokeWidth="0.8" strokeLinejoin="round">
            <polygon
              points={pts([p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)])}
              fill="#e9f3ff"
            />
            <polygon
              points={pts([p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0)])}
              fill="#a9c6e8"
            />
            <polygon
              points={pts([p(1, 0, 1), p(1, 1, 1), p(1, 1, 0), p(1, 0, 0)])}
              fill="#7ea6d4"
            />
          </g>
        );
      })}
    </svg>
  );
}

/** A box of unit cubes: the learner finds its volume. */
export function CubeVolume({ config }: { config: Config }) {
  const { t, locale } = useI18n();
  const [l, w, h] = [n(config, 'length'), n(config, 'width'), n(config, 'height')];
  const unit = unitLabel(String(config.unit), locale);
  return (
    <figure>
      <IsoCubes cubes={boxCubes(l, w, h)} label={t('activity.cube', { l, w, h, unit })} />
      <figcaption className="hint">
        {l} × {w} × {h} {unit}
      </figcaption>
    </figure>
  );
}

/** A solid made of cubes, seen isometrically or straight on from the front, top or side. */
export function Geometry3D({ config, answering = false }: { config: Config; answering?: boolean }) {
  const { t } = useI18n();
  const cubes = config.cubes as [number, number, number][];
  const view = config.view as 'isometric' | 'front' | 'top' | 'side';
  if (view === 'isometric') {
    return (
      <figure>
        <IsoCubes
          cubes={cubes}
          // when the count is the answer, the screen reader text does not say it
          label={answering ? t('activity.solid.ask') : t('activity.solid', { count: cubes.length })}
        />
      </figure>
    );
  }
  const cells = viewCells(cubes, view);
  const [cols, rows] = [
    Math.max(...cells.map((c) => c[0])) + 1,
    Math.max(...cells.map((c) => c[1])) + 1,
  ];
  const size = Math.min(30, 260 / Math.max(cols, rows));
  return (
    <figure>
      <svg
        viewBox={`0 0 ${cols * size + 8} ${rows * size + 8}`}
        className="drawing"
        role="img"
        aria-label={t(`activity.view.${view}`, { count: cells.length })}
      >
        {cells.map(([cx, cy]) => (
          <rect
            key={`${cx}-${cy}`}
            x={4 + cx * size}
            y={4 + (rows - 1 - cy) * size}
            width={size}
            height={size}
            fill={FILL}
            stroke="currentColor"
          />
        ))}
      </svg>
    </figure>
  );
}
