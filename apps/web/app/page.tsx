'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { useI18n } from '../components/i18n-provider';
import { ErrorText, LanguageSwitcher, LinkButton } from '../components/ui';
import { useLoad } from '../components/use-load';
import { api } from '../lib/api';

interface NewsPost {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  publishedAt: string;
}

/**
 * S1: the home page. News and announcements come first; sign-in and
 * registration sit to the side (below the news on a phone). Parents come
 * first: a child needs a parent account.
 */
export default function HomePage() {
  const { t, locale } = useI18n();
  const load = useCallback(
    () => api<{ items: NewsPost[] }>(`/news?locale=${encodeURIComponent(locale)}`),
    [locale],
  );
  const { data, error } = useLoad(load);
  const [teacherNote, setTeacherNote] = useState(false);

  return (
    <main className="home">
      <header className="home-head">
        <div>
          <h1>{t('app.name')}</h1>
          <p className="lead">{t('app.tagline')}</p>
        </div>
        <div className="home-head-actions">
          <LanguageSwitcher />
          <Link href="/login" className="button secondary home-signin">
            {t('home.signIn')}
          </Link>
        </div>
      </header>

      <div className="home-grid">
        <section aria-labelledby="home-news" className="home-news">
          <h2 id="home-news">{t('home.news')}</h2>
          <ErrorText message={error} />
          {data?.items.length === 0 && <p className="hint">{t('home.newsEmpty')}</p>}
          {data?.items.map((post) => (
            <article key={post.id} className={`news-post${post.pinned ? ' pinned' : ''}`}>
              <h3>
                {post.pinned && <span className="tag">{t('home.pinned')}</span>} {post.title}
              </h3>
              <time dateTime={post.publishedAt} className="hint">
                {new Date(post.publishedAt).toLocaleDateString(
                  locale === 'uz-Latn' ? 'uz' : locale,
                )}
              </time>
              {post.body.split(/\n{2,}/).map((paragraph, i) => (
                // Plain text only (C-13): never parsed as markup.
                <p key={i}>{paragraph}</p>
              ))}
            </article>
          ))}
        </section>

        <aside className="home-enter stack" aria-labelledby="home-enter">
          <h2 id="home-enter">{t('home.enter')}</h2>
          <LinkButton href="/signup">{t('welcome.parent')}</LinkButton>
          <LinkButton href="/child-login" variant="secondary">
            {t('welcome.student')}
          </LinkButton>
          <button type="button" className="text-link" onClick={() => setTeacherNote(true)}>
            {t('welcome.teacher')}
          </button>
          {teacherNote && <p role="status">{t('welcome.teacherSoon')}</p>}
          <Link href="/login" className="text-link">
            {t('welcome.haveAccount')}
          </Link>
          <Link href="/pricing" className="text-link">
            {t('parent.pricing')}
          </Link>
        </aside>
      </div>
    </main>
  );
}
