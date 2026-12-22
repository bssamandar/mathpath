'use client';

import Link from 'next/link';
import { use, useCallback } from 'react';
import { useI18n } from '../../../components/i18n-provider';
import { SignedIn } from '../../../components/signed-in';
import { TopicPath } from '../../../components/topic-path';
import { ErrorText } from '../../../components/ui';
import { useLoad } from '../../../components/use-load';
import { api } from '../../../lib/api';
import type { CourseTree } from '../../../lib/lesson';
import { focusOf, pathNodes } from '../../../lib/path';

/** One course: each chapter as a path of topics; paid topics show as locked (UX S3). */
export default function CoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = use(params);
  const { t, locale } = useI18n();
  const load = useCallback(
    () => api<CourseTree>(`/courses/${courseId}?locale=${encodeURIComponent(locale)}`),
    [courseId, locale],
  );
  const { data, error } = useLoad(load);
  const currentId = data ? (focusOf(data)?.currentId ?? null) : null;
  return (
    <SignedIn title={data?.title ?? ''}>
      <Link className="text-link" href="/student">
        ← {t('course.allCourses')}
      </Link>
      <ErrorText message={error} />
      {data?.chapters.map((chapter) => (
        <section key={chapter.id} className="list-section">
          <h2>{chapter.title}</h2>
          <TopicPath nodes={pathNodes(chapter.topics, currentId)} courseId={courseId} />
        </section>
      ))}
    </SignedIn>
  );
}
