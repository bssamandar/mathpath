'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import { ProgressCard } from '../../components/gamification';
import { useI18n } from '../../components/i18n-provider';
import { SignedIn } from '../../components/signed-in';
import { TopicPath } from '../../components/topic-path';
import { ErrorText } from '../../components/ui';
import { useLoad } from '../../components/use-load';
import { api } from '../../lib/api';
import { nameKey, type GamificationSummary } from '../../lib/gamification';
import { en } from '../../lib/i18n/en';
import type { CourseTree, Lesson, Track } from '../../lib/lesson';
import { focusOf, pathNodes, stepProgress } from '../../lib/path';
import type { DueReview } from '../../lib/practice';

const KEYS = Object.keys(en);
/** A due review takes about this many minutes (a handful of questions). */
const MINUTES_PER_REVIEW = 2;

/**
 * Student home (UX S3, design canvas "Path"): level and streak on top, the
 * topic to continue, reviews and today's quest, then the chapter as a path.
 */
export default function StudentHomePage() {
  const { t, locale } = useI18n();
  const q = `locale=${encodeURIComponent(locale)}`;

  // Courses, then the first course's tree, then the lesson to continue: one
  // chain, because each step needs the one before it.
  const load = useCallback(async () => {
    const tracks = await api<{ items: Track[] }>(`/tracks?${q}`);
    const course = tracks.items.flatMap((track) => track.courses)[0];
    if (!course) return { tracks: tracks.items, tree: null, lesson: null };
    const tree = await api<CourseTree>(`/courses/${course.id}?${q}`);
    const currentId = focusOf(tree)?.currentId;
    // The step count is a bonus: without it the card still links to the topic.
    const lesson = currentId
      ? await api<Lesson>(`/topics/${currentId}/lesson?${q}`).catch(() => null)
      : null;
    return { tracks: tracks.items, tree, lesson };
  }, [q]);
  const { data, error } = useLoad(load);

  // Reviews and progress are bonuses: if they fail, the path still shows.
  const loadDue = useCallback(() => api<{ items: DueReview[] }>(`/me/reviews/due?${q}`), [q]);
  const { data: due } = useLoad(loadDue);
  const loadProgress = useCallback(() => api<GamificationSummary>('/me/gamification'), []);
  const { data: progress } = useLoad(loadProgress);

  const tree = data?.tree ?? null;
  const focus = tree ? focusOf(tree) : null;
  const current = focus?.chapter.topics.find((topic) => topic.id === focus.currentId);
  const steps = data?.lesson ? stepProgress(data.lesson.steps) : null;
  const courses = data?.tracks.flatMap((track) => track.courses) ?? [];
  const quest = progress?.quests.find((item) => !item.completed);
  const questName = quest
    ? (() => {
        const key = nameKey('quest', quest.code, KEYS);
        return key ? t(key, { n: quest.target }) : quest.code;
      })()
    : null;

  return (
    <SignedIn>
      <header className="home-head">
        <div className="hello">
          <span className="avatar" aria-hidden="true">
            {progress?.level ?? '·'}
          </span>
          <div>
            <p className="hello-title">{t('home.hello')}</p>
            {progress && (
              <p className="hint">
                {t('home.levelLine', { level: progress.level, xp: progress.xpTotal })}
              </p>
            )}
          </div>
        </div>
        {progress && (
          <div className="chips">
            <span className="chip" title={t('streak.days', { n: progress.streak.current })}>
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-6 1.5 1 2 2 2 3 1-2 1-5 1-7z"
                  fill="#FFB020"
                  stroke="#B45309"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
              <span aria-hidden="true">{progress.streak.current}</span>
              <span className="visually-hidden">
                {t('streak.days', { n: progress.streak.current })}
              </span>
            </span>
            <span className="chip">
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor" />
              </svg>
              <span aria-hidden="true">{progress.xpTotal}</span>
              <span className="visually-hidden">{t('xp.total', { n: progress.xpTotal })}</span>
            </span>
          </div>
        )}
      </header>

      <ErrorText message={error} />
      {data && courses.length === 0 && (
        <>
          <h1>{t('student.title')}</h1>
          <p>{t('student.empty')}</p>
        </>
      )}

      {tree && (
        <section className="continue-card" aria-labelledby="continue-title">
          <div className="continue-top">
            <span className="eyebrow">{t('home.continue')}</span>
            {steps && steps.total > 0 && (
              <span className="eyebrow-note">
                {t('home.stepOf', { n: steps.step, total: steps.total })}
              </span>
            )}
          </div>
          <h1 id="continue-title">{current ? current.title : tree.title}</h1>
          {steps && steps.total > 0 && (
            <div className="step-bars" aria-hidden="true">
              {Array.from({ length: steps.total }, (_, i) => (
                <span
                  key={i}
                  className={i + 1 < steps.step ? 'done' : i + 1 === steps.step ? 'now' : ''}
                />
              ))}
            </div>
          )}
          {current ? (
            <Link className="continue-button" href={`/learn/${current.id}?course=${tree.id}`}>
              {t('home.continueButton')}
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
          ) : (
            <p className="continue-done">{t('home.allMastered')}</p>
          )}
        </section>
      )}

      {(progress || (due && due.items.length > 0)) && (
        <div className="home-tiles">
          {due && due.items.length > 0 && (
            <Link className="home-tile attention" href={`/review/${due.items[0]!.topicId}`}>
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 11a8 8 0 1 0-2.3 5.7" />
                <path d="M20 4v7h-7" />
              </svg>
              <span>
                <strong>{t('home.reviews', { n: due.items.length })}</strong>
                <span>{t('home.reviewsTime', { min: due.items.length * MINUTES_PER_REVIEW })}</span>
              </span>
            </Link>
          )}
          {progress && (
            <div className="home-tile">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--color-success)"
                strokeWidth="2.2"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <circle cx="12" cy="12" r="4.5" />
                <circle cx="12" cy="12" r="1" fill="var(--color-success)" />
              </svg>
              <span>
                <strong>{t('home.todayQuest')}</strong>
                <span className="hint">
                  {quest
                    ? `${questName} · ${quest.progress}/${quest.target}`
                    : t('home.questsDone')}
                </span>
              </span>
            </div>
          )}
        </div>
      )}

      {tree && focus && (
        <section className="list-section">
          <h2>{focus.chapter.title}</h2>
          <TopicPath nodes={pathNodes(focus.chapter.topics, focus.currentId)} courseId={tree.id} />
          <Link className="text-link" href={`/course/${tree.id}`}>
            {tree.title} →
          </Link>
        </section>
      )}

      {courses.length > 1 && (
        <section className="list-section">
          <h2>{t('home.otherCourses')}</h2>
          <ul className="cards">
            {courses.map((course) => (
              <li key={course.id}>
                <Link className="card" href={`/course/${course.id}`}>
                  {course.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {progress && <ProgressCard summary={progress} />}
    </SignedIn>
  );
}
