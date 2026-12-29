'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, use, useCallback, useEffect, useState } from 'react';
import { ActivityStep } from '../../../components/activity-step';
import { useI18n } from '../../../components/i18n-provider';
import { NumberText } from '../../../components/math-text';
import { SignedIn } from '../../../components/signed-in';
import { TopicPictures } from '../../../components/topic-pictures';
import { MasteryStep } from '../../../components/mastery-step';
import { PracticeStep } from '../../../components/practice-step';
import { Button, ErrorText } from '../../../components/ui';
import { useLoad } from '../../../components/use-load';
import { VideoPlayer } from '../../../components/video-player';
import { api } from '../../../lib/api';
import type { Activity } from '../../../lib/activities';
import { type Lesson, type LessonStep, resumeIndex, withExercises } from '../../../lib/lesson';

/** The lesson player (UX S4–S5): one step at a time, with a stepper on top. */
export default function LearnPage({ params }: { params: Promise<{ topicId: string }> }) {
  const { topicId } = use(params);
  return (
    <Suspense>
      <LessonView topicId={topicId} />
    </Suspense>
  );
}

function LessonView({ topicId }: { topicId: string }) {
  const { t, locale } = useI18n();
  const courseId = useSearchParams().get('course');
  const back = courseId ? `/course/${encodeURIComponent(courseId)}` : '/student';
  const load = useCallback(
    () => api<Lesson>(`/topics/${topicId}/lesson?locale=${encodeURIComponent(locale)}`),
    [topicId, locale],
  );
  const { data: base, error } = useLoad(load);
  // Interactive exercises are optional: while the feature is off the list is empty.
  const loadActivities = useCallback(
    () =>
      api<{ items: Activity[] }>(
        `/topics/${topicId}/activities?locale=${encodeURIComponent(locale)}`,
      ).then((r) => r.items),
    [topicId, locale],
  );
  const { data: activities, reload: reloadActivities } = useLoad(loadActivities);
  const lesson = base && activities ? withExercises(base, activities) : base;
  const [current, setCurrent] = useState<number | null>(null);
  const [seen, setSeen] = useState<Set<number>>(new Set());
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (lesson && current === null) setCurrent(resumeIndex(lesson.steps));
  }, [lesson, current]);

  const step = lesson && current !== null ? lesson.steps[current] : undefined;
  const markSeen = (index: number) => setSeen((s) => new Set(s).add(index));
  /**
   * Records a video or activity step as done. A video counts once it ends or
   * the learner moves on; an activity only once it is solved, so the home
   * page never says "step 3 of 4" for activities that were skipped. Practice
   * and tests finish through their attempts. A failure here is not worth
   * interrupting the learner for.
   */
  const completeStep = (s: LessonStep | undefined) => {
    if (!s || s.index < 0 || s.completed || (s.type !== 'video' && s.type !== 'activity')) return;
    api(`/topics/${topicId}/steps/${s.index}/complete`, { method: 'POST' }).catch(() => {});
  };
  /**
   * Leaving a step: everything but unsolved exercises counts as seen. The
   * activity step is recorded with the server's own flag, since the merged one
   * already reads "done" once every exercise is solved.
   */
  const leave = (index: number) => {
    const s = lesson?.steps[index];
    if (s?.type === 'activity') {
      if ((activities ?? []).some((a) => !a.done)) return;
      markSeen(index);
      completeStep(base?.steps.find((b) => b.index === s.index));
      return;
    }
    markSeen(index);
    completeStep(s);
  };
  const goTo = (index: number) => {
    if (current !== null) leave(current);
    setCurrent(index);
    window.scrollTo({ top: 0 });
  };

  return (
    <SignedIn title={lesson?.title ?? ''}>
      <Link className="text-link" href={back}>
        ← {t('lesson.toCourse')}
      </Link>
      <ErrorText message={error} />
      {lesson && current !== null && (
        <>
          <ol
            className="stepper"
            aria-label={t('lesson.step', { n: current + 1, total: lesson.steps.length })}
          >
            {lesson.steps.map((s, i) => (
              <li
                key={s.index}
                className={i === current ? 'current' : s.completed || seen.has(i) ? 'done' : ''}
                aria-current={i === current ? 'step' : undefined}
              >
                <span className="visually-hidden">{t(`step.${s.type}`)}</span>
              </li>
            ))}
          </ol>
          <p className="hint">
            {t('lesson.step', { n: current + 1, total: lesson.steps.length })} ·{' '}
            {step && t(`step.${step.type}`)}
          </p>

          {finished ? (
            <section className="done" role="status">
              <p className="lead">{t('lesson.done')}</p>
            </section>
          ) : (
            step && (
              <>
                {/* the topic's pictures go with its explanation, or the first step when there is none */}
                {(step.type === 'text' ||
                  (current === 0 && !lesson.steps.some((s) => s.type === 'text'))) && (
                  <TopicPictures topicId={topicId} />
                )}
                <StepView
                  key={step.index}
                  step={step}
                  topicId={topicId}
                  courseId={courseId}
                  activities={activities ?? []}
                  onActivityChange={reloadActivities}
                  onDone={() => {
                    markSeen(current);
                    completeStep(step);
                  }}
                  onPractise={() => {
                    const practice = lesson.steps.findIndex((s) => s.type === 'practice');
                    if (practice !== -1) goTo(practice);
                  }}
                />
              </>
            )
          )}

          <div className="row lesson-nav">
            <Button
              type="button"
              variant="secondary"
              disabled={current === 0 && !finished}
              onClick={() => (finished ? setFinished(false) : goTo(current - 1))}
            >
              {t('lesson.previous')}
            </Button>
            {finished ? (
              <Link className="button primary" href={back}>
                {t('lesson.toCourse')}
              </Link>
            ) : (
              <Button
                type="button"
                onClick={() => {
                  if (current < lesson.steps.length - 1) goTo(current + 1);
                  else {
                    leave(current);
                    setFinished(true);
                  }
                }}
              >
                {t('lesson.next')}
              </Button>
            )}
          </div>
        </>
      )}
    </SignedIn>
  );
}

/** One step: video, interactive activity, practice, mastery test, or a note about reviews. */
function StepView({
  step,
  topicId,
  courseId,
  activities,
  onActivityChange,
  onDone,
  onPractise,
}: {
  step: LessonStep;
  topicId: string;
  courseId: string | null;
  activities: Activity[];
  onActivityChange(): void;
  onDone(): void;
  onPractise(): void;
}) {
  const { t } = useI18n();
  if (step.type === 'video' && step.mediaId) {
    return <VideoPlayer mediaId={step.mediaId} onEnded={onDone} />;
  }
  if (step.type === 'text') {
    return (
      <section className="lesson-text">
        {(step.body ?? '').split(/\n{2,}/).map((paragraph, i) => (
          // Plain text only (C-13): paragraphs are split on blank lines, never parsed as markup.
          <p key={i}>
            <NumberText text={paragraph} />
          </p>
        ))}
      </section>
    );
  }
  if (step.type === 'practice') {
    return (
      <>
        {step.prompt && (
          <p className="lead">
            <NumberText text={step.prompt} />
          </p>
        )}
        <PracticeStep topicId={topicId} onProgress={onDone} />
      </>
    );
  }
  if (step.type === 'mastery_test') {
    return <MasteryStep topicId={topicId} courseId={courseId} onPractise={onPractise} />;
  }
  if (step.type === 'activity' && activities.length > 0) {
    return <ActivityStep activities={activities} onChange={onActivityChange} />;
  }
  if (step.type === 'review') {
    return (
      <section className="step-placeholder">
        <p className="lead">{t('lesson.reviewStep')}</p>
      </section>
    );
  }
  return (
    <section className="step-placeholder">
      {step.prompt && (
        <p className="lead">
          <NumberText text={step.prompt} />
        </p>
      )}
      <p className="hint">{t('lesson.comingSoon')}</p>
    </section>
  );
}
