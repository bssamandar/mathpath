'use client';

import { useState } from 'react';
import {
  type Activity,
  type Grade,
  formatNumber,
  lineTicks,
  slicePath,
  triangleLabels,
  triangleLayout,
  unitLabel,
} from '../lib/activities';
import { api, ApiError } from '../lib/api';
import type { QuestionVisual } from '../lib/practice';
import {
  AverageBalance,
  DecimalGrid,
  FractionOperation,
  PercentageGrid,
  PlaceValue,
  StepSolver,
} from './activity-numbers';
import {
  AngleExplorer,
  CompositeArea,
  CubeVolume,
  Geometry3D,
  QuadrilateralExplorer,
  RatioBar,
} from './activity-geometry';
import {
  AngleRelationships,
  CoordinatePlot,
  DataChart,
  LiquidVolume,
  PolygonAngles,
  RateTable,
  UnitConversion,
} from './activity-data';
import { ExploreControls } from './activity-explore';
import { ChoiceList, Construct, DragDrop, MatchingPairs, OrderList } from './activity-interactive';
import { useI18n } from './i18n-provider';
import { NumberText } from './math-text';
import { Button } from './ui';

/** The exercises of one topic, one after another. Staff publish them; the server grades them. */
export function ActivityStep({
  activities,
  onChange,
}: {
  activities: Activity[];
  onChange(): void;
}) {
  return (
    <div className="activities">
      {activities.map((a) => (
        <Exercise key={a.revisionId} activity={a} onChange={onChange} />
      ))}
    </div>
  );
}

function Exercise({ activity: first, onChange }: { activity: Activity; onChange(): void }) {
  const { t, locale } = useI18n();
  const [activity, setActivity] = useState(first);
  const [value, setValue] = useState('');
  const [result, setResult] = useState<Grade | { error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(activity.done);

  if (!activity.supported) {
    return (
      <section className="step-placeholder">
        <p className="lead">
          <NumberText text={activity.prompt} />
        </p>
        <p className="hint">{t('lesson.comingSoon')}</p>
      </section>
    );
  }

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const grade = await api<Grade>(`/activities/${activity.revisionId}/attempts`, {
        method: 'POST',
        body: activity.instanceId ? { ...body, instanceId: activity.instanceId } : body,
      });
      setResult(grade);
      if (grade.correct !== false) {
        setDone(true);
        onChange();
      }
    } catch (e) {
      setResult({ error: e instanceof ApiError && e.status === 429 ? 'limit' : 'failed' });
    } finally {
      setBusy(false);
    }
  }

  async function another() {
    setBusy(true);
    try {
      const next = await api<Activity>(
        `/activities/${activity.revisionId}/instances?locale=${encodeURIComponent(locale)}`,
        {
          method: 'POST',
          body: {},
        },
      );
      setActivity(next);
      setValue('');
      setResult(null);
      setDone(next.done);
    } catch (e) {
      setResult({ error: e instanceof ApiError && e.status === 429 ? 'limit' : 'failed' });
    } finally {
      setBusy(false);
    }
  }

  const answering = activity.kind === 'number';
  const shared = { busy, done, onSubmit: (body: Record<string, unknown>) => void send(body) };
  return (
    <section className="exercise" aria-label={activity.prompt}>
      <p className="lead">
        <NumberText text={activity.prompt} />
      </p>
      <Drawing activity={activity} />
      {activity.explore && (
        <ExploreControls
          revisionId={activity.revisionId}
          explore={activity.explore}
          onMove={(next) =>
            setActivity((a) => ({ ...a, config: next.config, explore: next.explore }))
          }
        />
      )}
      {answering ? (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            void send({ value, ...(activity.unit ? { unit: activity.unit } : {}) });
          }}
        >
          <label className="visually-hidden" htmlFor={`a-${activity.ref}`}>
            {t('activity.answer')}
          </label>
          <input
            id={`a-${activity.ref}`}
            className="input"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={done}
          />
          {activity.unit && <span aria-hidden="true">{unitLabel(activity.unit, locale)}</span>}
          <Button type="submit" busy={busy} disabled={done || value.trim() === ''}>
            {t('activity.check')}
          </Button>
        </form>
      ) : activity.kind === 'choice' || activity.kind === 'multi' ? (
        <ChoiceList
          key={activity.instanceId ?? activity.revisionId}
          options={activity.options ?? []}
          multiple={activity.kind === 'multi'}
          {...shared}
        />
      ) : activity.kind === 'order' ? (
        <OrderList
          key={activity.instanceId ?? activity.revisionId}
          options={activity.options ?? []}
          {...shared}
        />
      ) : activity.kind === 'drag_drop' ? (
        <DragDrop config={activity.config as never} {...shared} />
      ) : activity.kind === 'matching' ? (
        <MatchingPairs config={activity.config as never} {...shared} />
      ) : activity.kind === 'construct' ? (
        <Construct config={activity.config as never} {...shared} />
      ) : (
        <Button type="button" busy={busy} disabled={done} onClick={() => void send({})}>
          {t('activity.understood')}
        </Button>
      )}
      {activity.instanceId && (
        <Button type="button" variant="secondary" busy={busy} onClick={() => void another()}>
          {t('activity.another')}
        </Button>
      )}
      <p role="status" className={done ? 'ok' : 'hint'}>
        {done && t('activity.done')}
        {!done &&
          result &&
          'error' in result &&
          t(result.error === 'limit' ? 'activity.errorLimit' : 'activity.errorFailed')}
        {!done && result && 'correct' in result && result.reason && t(`activity.${result.reason}`)}
        {!done &&
          result &&
          'correct' in result &&
          !result.reason &&
          result.correct === false &&
          t('activity.wrong')}
      </p>
    </section>
  );
}

function num(config: Record<string, unknown>, key: string): number {
  return Number(config[key]);
}

/** One drawing per component. Each is plain SVG with a text alternative. */
export function Drawing({ activity }: { activity: Activity }) {
  if (['drag_drop', 'matching', 'construct'].includes(activity.kind)) return null;
  if (activity.component === 'triangle_area') return <TriangleArea config={activity.config} />;
  if (activity.component === 'number_line') {
    return <NumberLine config={activity.config} showTarget={activity.mode !== 'explore'} />;
  }
  const config = activity.config;
  switch (activity.component) {
    case 'place_value':
      return <PlaceValue config={config} answering={activity.mode === 'answer'} />;
    case 'fraction_operation':
      return <FractionOperation config={config} />;
    case 'decimal_grid':
      return <DecimalGrid config={config} />;
    case 'percentage_grid':
      return <PercentageGrid config={config} />;
    case 'step_solver':
      return <StepSolver config={config} />;
    case 'average_balance':
      return <AverageBalance config={config} />;
    case 'composite_area':
      return <CompositeArea config={config} />;
    case 'quadrilateral_explorer':
      return <QuadrilateralExplorer config={config} />;
    case 'ratio_bar':
      return <RatioBar config={config} />;
    case 'angle_explorer':
      return <AngleExplorer config={config} mode={activity.mode} />;
    case 'protractor':
      return <AngleExplorer config={config} mode={activity.mode} protractor />;
    case 'cube_volume':
      return <CubeVolume config={config} />;
    case 'geometry_3d':
      return <Geometry3D config={config} answering={activity.mode === 'answer'} />;
    case 'data_chart':
      return <DataChart config={config} />;
    case 'coordinate_plot':
      return <CoordinatePlot config={config} />;
    case 'angle_relationships':
      return <AngleRelationships config={config} />;
    case 'polygon_angles':
      return <PolygonAngles config={config} />;
    case 'unit_conversion':
      return <UnitConversion config={config} />;
    case 'rate_table':
      return <RateTable config={config} />;
    case 'liquid_volume':
      return <LiquidVolume config={config} />;
    default:
      return <FractionModel config={config} display={activity.mode === 'display'} />;
  }
}

/**
 * A triangle on its base. `showAltitude` draws the dashed altitude (and the
 * dashed extension of the base when its foot lies outside). The numbers are
 * separate: `showBaseLabel` (default true) and `showHeightLabel` (default:
 * as `showAltitude`). The screen reader text says exactly the numbers drawn,
 * never one the picture hides. Every label stays inside the drawing (F-45).
 */
function TriangleArea({ config }: { config: Record<string, unknown> }) {
  const { t, locale } = useI18n();
  const base = num(config, 'base');
  const height = num(config, 'height');
  const offset = num(config, 'apexOffset');
  const unit = unitLabel(String(config.unit), locale);
  const l = triangleLayout(base, height, offset);
  const altitude = config.showAltitude === true;
  const showBase = config.showBaseLabel !== false;
  const showHeight =
    typeof config.showHeightLabel === 'boolean' ? config.showHeightLabel : altitude;
  const baseText = showBase ? `${formatNumber(base, locale)} ${unit}` : null;
  const heightText = showHeight ? `${formatNumber(height, locale)} ${unit}` : null;
  const labels = triangleLabels(l, baseText, heightText);
  const v = labels.viewBox;
  const grid = [];
  if (config.showGrid === true) {
    for (let x = 0; x <= base; x += 1) {
      grid.push(
        <line
          key={`x${x}`}
          x1={l.a.x + x * l.scale}
          y1={l.apex.y}
          x2={l.a.x + x * l.scale}
          y2={l.a.y}
        />,
      );
    }
    for (let y = 0; y <= height; y += 1) {
      grid.push(
        <line
          key={`y${y}`}
          x1={l.a.x}
          y1={l.a.y - y * l.scale}
          x2={l.b.x}
          y2={l.a.y - y * l.scale}
        />,
      );
    }
  }
  const b = formatNumber(base, locale);
  const h = formatNumber(height, locale);
  const label = showBase
    ? showHeight
      ? t('activity.triangle', { base: b, height: h, unit })
      : t('activity.triangle.base', { base: b, unit })
    : showHeight
      ? t('activity.triangle.height', { height: h, unit })
      : t('activity.triangle.plain');
  const outside = offset < 0 || offset > base;
  return (
    <figure>
      <svg
        viewBox={`${v.x} ${v.y} ${v.width} ${v.height}`}
        className="drawing"
        role="img"
        aria-label={label}
      >
        <g stroke="var(--color-border)" strokeWidth="0.5">
          {grid}
        </g>
        <polygon
          points={`${l.a.x},${l.a.y} ${l.b.x},${l.b.y} ${l.apex.x},${l.apex.y}`}
          fill="var(--color-accent-soft, #cfe8ff)"
          stroke="currentColor"
          strokeWidth="2"
        />
        {altitude && (
          <line
            x1={l.apex.x}
            y1={l.apex.y}
            x2={l.foot.x}
            y2={l.foot.y}
            stroke="currentColor"
            strokeDasharray="4 3"
          />
        )}
        {altitude && outside && (
          <line
            x1={offset < 0 ? l.foot.x : l.b.x}
            y1={l.a.y}
            x2={offset < 0 ? l.a.x : l.foot.x}
            y2={l.a.y}
            stroke="currentColor"
            strokeDasharray="2 3"
          />
        )}
        {labels.base && (
          <text
            x={labels.base.x}
            y={labels.base.y}
            textAnchor="middle"
            fontSize="12"
            fill="currentColor"
          >
            {baseText}
          </text>
        )}
        {labels.height && (
          <text
            x={labels.height.x}
            y={labels.height.y}
            textAnchor={labels.height.anchor}
            fontSize="12"
            fill="currentColor"
          >
            {heightText}
          </text>
        )}
      </svg>
    </figure>
  );
}

function NumberLine({
  config,
  showTarget,
}: {
  config: Record<string, unknown>;
  showTarget: boolean;
}) {
  const { t, locale } = useI18n();
  const min = num(config, 'min');
  const max = num(config, 'max');
  const ticks = lineTicks(min, max, num(config, 'ticks'));
  const x = (at: number) => 20 + at * 260;
  // In answer mode the server sends only where the marker sits (targetAt, 0..1).
  const target =
    config.targetAt !== undefined
      ? num(config, 'targetAt')
      : config.target === undefined
        ? null
        : (num(config, 'target') - min) / (max - min);
  const labelEvery = Math.ceil(ticks.length / 11);
  return (
    <figure>
      <svg
        viewBox="0 0 300 70"
        className="drawing"
        role="img"
        aria-label={t('activity.line', { min, max })}
      >
        <line x1="20" y1="35" x2="280" y2="35" stroke="currentColor" strokeWidth="2" />
        {ticks.map((k, i) => (
          <g key={i}>
            <line x1={x(k.at)} y1="29" x2={x(k.at)} y2="41" stroke="currentColor" />
            {(i % labelEvery === 0 || i === ticks.length - 1) && (
              <text x={x(k.at)} y="58" textAnchor="middle" fontSize="11" fill="currentColor">
                {formatNumber(k.value, locale)}
              </text>
            )}
          </g>
        ))}
        {showTarget && target !== null && (
          <circle cx={x(target)} cy="35" r="6" fill="var(--color-accent, #c0392b)" />
        )}
      </svg>
    </figure>
  );
}

function FractionModel({
  config,
  display = false,
}: {
  config: Record<string, unknown>;
  display?: boolean;
}) {
  const { t } = useI18n();
  const parts = num(config, 'parts');
  // Shown with a question: the target part is shaded and nothing can be changed.
  const target = Array.isArray(config.target) ? Number(config.target[0]) : 0;
  const [picked, setPicked] = useState<Set<number>>(
    new Set(display ? Array.from({ length: target }, (_, i) => i) : []),
  );
  const toggle = (i: number) =>
    setPicked((s) => {
      const n = new Set(s);
      if (!n.delete(i)) n.add(i);
      return n;
    });
  const circle = config.shape === 'circle';
  return (
    <figure>
      <svg
        viewBox="0 0 300 130"
        className="drawing"
        role="group"
        aria-label={t('activity.parts', { parts })}
      >
        {Array.from({ length: parts }, (_, i) => {
          const shared = {
            fill: picked.has(i) ? 'var(--color-accent, #c0392b)' : 'var(--color-surface, #fff)',
            stroke: 'currentColor',
            strokeWidth: 1.5,
            ...(display
              ? {}
              : {
                  role: 'checkbox',
                  'aria-checked': picked.has(i),
                  'aria-label': String(i + 1),
                  tabIndex: 0,
                  style: { cursor: 'pointer' },
                  onClick: () => toggle(i),
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault();
                      toggle(i);
                    }
                  },
                }),
          } as const;
          return circle ? (
            <path key={i} d={slicePath(i, parts, 55, 150, 65)} {...shared} />
          ) : (
            <rect
              key={i}
              x={20 + (i * 260) / parts}
              y="35"
              width={260 / parts}
              height="60"
              {...shared}
            />
          );
        })}
      </svg>
      <figcaption className="hint">
        {picked.size}/{parts}
      </figcaption>
    </figure>
  );
}

/** The picture that goes with a generated question; no input, no slider. */
export function QuestionPicture({ visual }: { visual: QuestionVisual }) {
  const activity: Activity = {
    revisionId: 'question-visual',
    ref: 'question-visual',
    component: visual.component,
    mode: 'display',
    kind: 'explore',
    supported: true,
    prompt: visual.caption,
    config: visual.config,
    unit: null,
    done: false,
  };
  return (
    <div className="exercise" role="group" aria-label={visual.caption}>
      <Drawing activity={activity} />
    </div>
  );
}
