'use client';

import { api } from '@mathpath/client';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { StaffShell } from '../../../../components/staff-shell';
import { Badge, ErrorText } from '../../../../components/ui';
import { errorMessage } from '../../../../lib/editor';
import { t } from '../../../../lib/i18n';
import type { RevisionStatus } from '../../../../lib/visuals';

interface Row {
  revisionId: string;
  ref: string;
  revisionNo: number;
  status: RevisionStatus;
  component: string;
  placement: string;
  mode: string;
  supported: boolean;
}

/** Every interactive exercise of a topic with its newest revision. */
export default function VisualsPage({ params }: { params: Promise<{ topicId: string }> }) {
  const { topicId } = use(params);
  return <StaffShell>{() => <List topicId={topicId} />}</StaffShell>;
}

function List({ topicId }: { topicId: string }) {
  const [items, setItems] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ items: Row[] }>(`/studio/topics/${topicId}/visuals`)
      .then((r) => {
        // Newest revision of each exercise first (the API sorts by reference then revision).
        const seen = new Set<string>();
        setItems(r.items.filter((x) => !seen.has(x.ref) && seen.add(x.ref)));
      })
      .catch((e: unknown) => setError(errorMessage(t, e)));
  }, [topicId]);
  return (
    <>
      <p>
        <Link href={`/topics/${topicId}`}>{t('questions.toTopic')}</Link>
      </p>
      <h1>{t('visuals.title')}</h1>
      <ErrorText message={error} />
      <p>
        <Link className="button primary" href={`/topics/${topicId}/visuals/new`}>
          {t('visuals.new')}
        </Link>
      </p>
      {items?.length === 0 && <p className="hint">{t('visuals.empty')}</p>}
      <ul className="list">
        {items?.map((v) => (
          <li key={v.revisionId}>
            <Link href={`/topics/${topicId}/visuals/${v.revisionId}`}>
              {v.ref} · {v.component}
            </Link>{' '}
            <Badge tone={v.status}>{t(`status.${v.status}`)}</Badge>{' '}
            <span>{t('visuals.revision', { n: v.revisionNo })}</span>
            {!v.supported && <span className="hint"> · {t('visuals.notShown')}</span>}
          </li>
        ))}
      </ul>
    </>
  );
}
