'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { MessageKey } from '../lib/i18n';
import type { NodeStatus, PathNode } from '../lib/path';
import { useI18n } from './i18n-provider';

const svg = (children: ReactNode, fill = 'none') => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill={fill}
    stroke={fill === 'none' ? 'currentColor' : 'none'}
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

const STAR = (
  <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z" />
);
const LOCK = (
  <>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>
);
const REDO = (
  <>
    <path d="M20 11a8 8 0 1 0-2.3 5.7" />
    <path d="M20 4v7h-7" />
  </>
);

/** What the line under a node says; colour is never the only sign (UX §2). */
const LABEL: Record<NodeStatus, MessageKey> = {
  mastered: 'course.mastered',
  review: 'course.needsReview',
  current: 'path.here',
  open: 'path.open',
  locked: 'path.locked',
};

/**
 * A chapter as a path of nodes: mastered topics with a star, the topic to
 * continue ringed, locked ones with a padlock.
 */
export function TopicPath({ nodes, courseId }: { nodes: PathNode[]; courseId: string }) {
  const { t } = useI18n();
  return (
    <ol className="path">
      {nodes.map((node, i) => {
        const dot =
          node.status === 'mastered'
            ? svg(STAR, 'currentColor')
            : node.status === 'locked'
              ? svg(LOCK)
              : node.status === 'review'
                ? svg(REDO)
                : i + 1;
        const sub =
          node.status === 'mastered' && node.mastery !== null
            ? `${t(LABEL.mastered)} · ${node.mastery}%`
            : t(LABEL[node.status]);
        const body = (
          <>
            <span className="dot" aria-hidden="true">
              {dot}
            </span>
            <span className="node-text">
              <span className="node-title">{node.title}</span>
              <span className="node-sub">{sub}</span>
            </span>
          </>
        );
        return (
          <li key={node.id} className={`path-node ${node.status}`}>
            {node.status === 'locked' ? (
              <span className="node-link" aria-disabled>
                {body}
              </span>
            ) : (
              <Link
                className="node-link"
                href={`/learn/${node.id}?course=${courseId}`}
                aria-current={node.status === 'current' ? 'step' : undefined}
              >
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ol>
  );
}
