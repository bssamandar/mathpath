'use client';

import { useCallback } from 'react';
import { api } from '../lib/api';
import { useI18n } from './i18n-provider';
import { useLoad } from './use-load';

export interface TopicPicture {
  id: string;
  kind: string;
  targetType: string;
  alt: string | null;
  caption: string | null;
  url: string | null;
}

/**
 * Pictures linked to the whole topic (assets-index `links[].type: "topic"`),
 * with their alt text and caption in the reader's language. The files were
 * sanitised on import (SVG) and come through short-lived signed URLs; a
 * picture without alt text is not shown. Pictures linked to a question or a
 * video scene are not drawn here.
 */
export function TopicPictures({ topicId }: { topicId: string }) {
  const { locale } = useI18n();
  const load = useCallback(
    () =>
      api<{ items: TopicPicture[] }>(
        `/topics/${topicId}/media?locale=${encodeURIComponent(locale)}`,
      ).then((r) => r.items),
    [topicId, locale],
  );
  const { data } = useLoad(load);
  const pictures = (data ?? []).filter(
    (p) => p.kind === 'image' && p.targetType === 'topic' && p.url && p.alt,
  );
  if (pictures.length === 0) return null;
  return (
    <section className="lesson-pictures">
      {pictures.map((p) => (
        <figure key={p.id}>
          <img src={p.url!} alt={p.alt!} loading="lazy" decoding="async" />
          {p.caption && <figcaption>{p.caption}</figcaption>}
        </figure>
      ))}
    </section>
  );
}
