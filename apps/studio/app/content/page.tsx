'use client';

import { api } from '@mathpath/client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { StaffShell } from '../../components/staff-shell';
import { Badge, ErrorText, PageHead } from '../../components/ui';
import { anyText, errorMessage } from '../../lib/editor';
import { t } from '../../lib/i18n';
import type { Tree } from '../../lib/tree';

/** Content tree (UX §3.4): track → course → chapter → topic, with each topic's newest version. */
export default function ContentPage() {
  return <StaffShell>{() => <TreeView />}</StaffShell>;
}

function TreeView() {
  const [tree, setTree] = useState<Tree | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Tree>('/studio/tree')
      .then(setTree)
      .catch((e: unknown) => setError(errorMessage(t, e)));
  }, []);

  return (
    <>
      <PageHead title={t('tree.title')} lead={t('tree.lead')} />
      <ErrorText message={error} />
      {tree && tree.tracks.flatMap((track) => track.courses).length === 0 && (
        <p className="empty">{t('tree.empty')}</p>
      )}
      {tree?.tracks.map((track) => (
        <section key={track.id} className="track-block">
          <h2 className="eyebrow">{anyText(track.title)}</h2>
          {track.courses.map((course) => (
            <article key={course.id} className="card course-card">
              <h3>{anyText(course.title)}</h3>
              {course.chapters.map((chapter) => (
                <div key={chapter.id} className="chapter-block">
                  <div className="chapter-head">
                    <h4>{anyText(chapter.title)}</h4>
                    <span className="hint">
                      {t('tree.topicsCount', { n: chapter.topics.length })}
                    </span>
                  </div>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th scope="col">{t('tree.topic')}</th>
                          <th scope="col">{t('tree.version')}</th>
                          <th scope="col">{t('tree.access')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {chapter.topics.map((topic) => (
                          <tr key={topic.id}>
                            <td>
                              <Link href={`/topics/${topic.id}`} className="row-link">
                                {anyText(topic.title) || topic.slug || t('tree.untitled')}
                              </Link>
                            </td>
                            <td>
                              {topic.latest ? (
                                <Badge tone={topic.latest.status}>
                                  {t('editor.version', { n: topic.latest.versionNo })} ·{' '}
                                  {t(`status.${topic.latest.status}`)}
                                </Badge>
                              ) : (
                                <Badge tone="neutral">{t('tree.noDraft')}</Badge>
                              )}
                            </td>
                            <td>
                              {topic.isFree ? (
                                <Badge tone="published">{t('tree.free')}</Badge>
                              ) : (
                                <span className="hint">{t('tree.paid')}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </article>
          ))}
        </section>
      ))}
    </>
  );
}
