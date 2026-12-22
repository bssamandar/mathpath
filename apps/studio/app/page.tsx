'use client';

import { api } from '@mathpath/client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { type Me, StaffShell } from '../components/staff-shell';
import { Badge, ErrorText, PageHead } from '../components/ui';
import type { Page, RiskReview } from '../lib/admin';
import { anyText, errorMessage, type VersionStatus } from '../lib/editor';
import { t } from '../lib/i18n';
import { type ContentStats, contentStats, share, type Tree } from '../lib/tree';

/**
 * Dashboard (design canvas "Dashboard"): what waits for staff today. Every
 * number comes from the content tree and, for admins, the risk queue; there
 * are no made-up metrics.
 */
export default function DashboardPage() {
  return <StaffShell>{(me) => <Dashboard me={me} />}</StaffShell>;
}

/** Statuses in the order a topic moves through them. */
const FLOW: VersionStatus[] = ['draft', 'in_review', 'changes_requested', 'approved', 'published'];

function Dashboard({ me }: { me: Me }) {
  const isAdmin = me.roles.includes('admin');
  const [stats, setStats] = useState<ContentStats | null>(null);
  const [risk, setRisk] = useState<{ n: number; more: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Tree>('/studio/tree')
      .then((tree) => setStats(contentStats(tree)))
      .catch((e: unknown) => setError(errorMessage(t, e)));
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    // The risk count is a bonus: if it fails, the rest of the page still shows.
    api<Page<RiskReview>>('/admin/risk-reviews?status=open')
      .then((page) => setRisk({ n: page.items.length, more: page.nextCursor !== null }))
      .catch(() => setRisk(null));
  }, [isAdmin]);

  const max = stats ? Math.max(stats.empty, ...FLOW.map((s) => stats.byStatus[s])) : 0;
  const riskText = risk ? `${risk.n}${risk.more ? '+' : ''}` : '–';

  return (
    <>
      <PageHead
        title={t('dash.title')}
        lead={t('dash.lead')}
        actions={
          <Link className="button primary" href="/content">
            {t('nav.tree')}
          </Link>
        }
      />
      <ErrorText message={error} />
      {stats && (
        <>
          <div className="kpis">
            <div className="card kpi">
              <span className="kpi-label">{t('dash.topics')}</span>
              <b>{stats.topics}</b>
              <span className="kpi-note">{t('dash.topicsNote', { n: stats.published })}</span>
            </div>
            <div className="card kpi">
              <span className="kpi-label">{t('dash.queue')}</span>
              <b>{stats.queue.length}</b>
              <span className="kpi-note">{t('dash.queueNote')}</span>
            </div>
            <div className="card kpi">
              <span className="kpi-label">{t('dash.drafts')}</span>
              <b>{stats.byStatus.draft}</b>
              <span className="kpi-note">{t('dash.draftsNote')}</span>
            </div>
            {isAdmin && (
              <Link className="card kpi kpi-link" href="/risk">
                <span className="kpi-label">{t('dash.risk')}</span>
                <b>{riskText}</b>
                <span className="kpi-note">{t('dash.riskNote')}</span>
              </Link>
            )}
          </div>

          <div className="dash-grid">
            <section className="card">
              <div className="card-head">
                <h2>{t('dash.queue')}</h2>
                <Link href="/content">{t('dash.all')}</Link>
              </div>
              {stats.queue.length === 0 ? (
                <p className="hint">{t('dash.queueEmpty')}</p>
              ) : (
                <ul className="rows">
                  {stats.queue.slice(0, 6).map((topic) => (
                    <li key={topic.id}>
                      <span className="row-main">
                        <Link href={`/topics/${topic.id}`} className="row-link">
                          {anyText(topic.title) || topic.slug}
                        </Link>
                        <span className="hint">
                          {anyText(topic.course)} · {anyText(topic.chapter)} ·{' '}
                          {t('editor.version', { n: topic.latest!.versionNo })}
                        </span>
                      </span>
                      <Badge tone={topic.latest!.status}>
                        {t(`status.${topic.latest!.status}`)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <h2>{t('dash.statusTitle')}</h2>
                <span className="hint">{t('dash.statusNote')}</span>
              </div>
              <ul className="bars">
                {FLOW.map((status) => (
                  <li key={status}>
                    <span className="bar-label">
                      <span>{t(`status.${status}`)}</span>
                      <b>{stats.byStatus[status]}</b>
                    </span>
                    <span className="bar-track" aria-hidden="true">
                      <span
                        className={`bar-fill fill-${status}`}
                        style={{ width: `${share(stats.byStatus[status], max)}%` }}
                      />
                    </span>
                  </li>
                ))}
                <li>
                  <span className="bar-label">
                    <span>{t('dash.noVersion')}</span>
                    <b>{stats.empty}</b>
                  </span>
                  <span className="bar-track" aria-hidden="true">
                    <span
                      className="bar-fill fill-empty"
                      style={{ width: `${share(stats.empty, max)}%` }}
                    />
                  </span>
                </li>
              </ul>
            </section>

            <section className="card">
              <div className="card-head">
                <h2>{t('dash.attention')}</h2>
              </div>
              {isAdmin && risk && risk.n > 0 && (
                <Link href="/risk" className="alert-row attention">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
                  </svg>
                  <span>{t('dash.attentionRisk', { n: riskText })}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
              {stats.empty > 0 && (
                <Link href="/content" className="alert-row">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 5h16v14H4zM8 9h8M8 13h5" />
                  </svg>
                  <span>{t('dash.attentionEmpty', { n: stats.empty })}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
              {!(isAdmin && risk && risk.n > 0) && stats.empty === 0 && (
                <p className="hint">{t('dash.attentionNone')}</p>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
