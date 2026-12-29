'use client';

import type { Activity } from '../lib/activities';
import { unitLabel } from '../lib/activities';
import { ChoiceList, Construct, DragDrop, MatchingPairs, OrderList } from './activity-interactive';
import { Drawing } from './activity-step';
import { useI18n } from './i18n-provider';
import { NumberText } from './math-text';

/**
 * An exercise as a learner sees it, with every answer control present but
 * connected to nothing (Studio's live preview). It never calls the API.
 */
export function ActivityPreview({ activity }: { activity: Activity }) {
  const { t, locale } = useI18n();
  const shared = { busy: false, done: false, onSubmit: () => undefined };
  return (
    <section className="exercise" aria-label={activity.prompt}>
      <p className="lead">
        <NumberText text={activity.prompt} />
      </p>
      <Drawing activity={activity} />
      {activity.explore && (
        <ul className="readouts">
          {activity.explore.parameters.map((p) => (
            <li key={p.name}>
              {p.label}: {p.value}
              {p.unit ? ` ${unitLabel(p.unit, locale)}` : ''} ({p.min}–{p.max})
            </li>
          ))}
          {activity.explore.readouts.map((r) => (
            <li key={r.label}>
              {r.label}: {r.value}
              {r.unit ? ` ${unitLabel(r.unit, locale)}` : ''}
            </li>
          ))}
        </ul>
      )}
      {activity.kind === 'number' ? (
        <div className="row">
          <label className="visually-hidden" htmlFor={`p-${activity.ref}`}>
            {t('activity.answer')}
          </label>
          <input id={`p-${activity.ref}`} className="input" inputMode="decimal" readOnly />
          {activity.unit && <span aria-hidden="true">{unitLabel(activity.unit, locale)}</span>}
        </div>
      ) : activity.kind === 'choice' || activity.kind === 'multi' ? (
        <ChoiceList
          options={activity.options ?? []}
          multiple={activity.kind === 'multi'}
          {...shared}
        />
      ) : activity.kind === 'order' ? (
        <OrderList options={activity.options ?? []} {...shared} />
      ) : activity.kind === 'drag_drop' ? (
        <DragDrop config={activity.config as never} {...shared} />
      ) : activity.kind === 'matching' ? (
        <MatchingPairs config={activity.config as never} {...shared} />
      ) : activity.kind === 'construct' ? (
        <Construct config={activity.config as never} {...shared} />
      ) : null}
    </section>
  );
}
