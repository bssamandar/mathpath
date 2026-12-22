'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useI18n } from '../components/i18n-provider';
import { LinkButton, Screen } from '../components/ui';
import { LOCALE_NAMES, LOCALES } from '../lib/i18n';

/** S1: language and welcome. Parents come first: a child needs a parent account. */
export default function WelcomePage() {
  const { t, locale, setLocale } = useI18n();
  const [teacherNote, setTeacherNote] = useState(false);
  return (
    <Screen languages={false}>
      <div className="welcome">
        <div className="hero" aria-hidden="true">
          <span className="tile t1">½</span>
          <span className="tile t2">+</span>
          <span className="tile t3">x²</span>
          <span className="tile t4">√</span>
        </div>
        <div>
          <h1>{t('welcome.title')}</h1>
          <p className="lead">
            {t('app.tagline')} {t('welcome.pickLanguage')}
          </p>
        </div>
        <div className="lang-list" role="radiogroup" aria-label={t('language.label')}>
          {LOCALES.map((code) => (
            <button
              key={code}
              type="button"
              role="radio"
              lang={code}
              className="lang-option"
              aria-checked={code === locale}
              onClick={() => setLocale(code)}
            >
              {LOCALE_NAMES[code]}
              {code === locale && (
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              )}
            </button>
          ))}
        </div>
        <div className="stack welcome-actions">
          <LinkButton href="/signup">{t('welcome.parent')}</LinkButton>
          <LinkButton href="/child-login" variant="secondary">
            {t('welcome.student')}
          </LinkButton>
          <div className="welcome-links">
            <Link href="/login" className="text-link">
              {t('welcome.haveAccount')}
            </Link>
            <button type="button" className="text-link" onClick={() => setTeacherNote(true)}>
              {t('welcome.teacher')}
            </button>
            <Link href="/pricing" className="text-link">
              {t('parent.pricing')}
            </Link>
          </div>
          {teacherNote && <p role="status">{t('welcome.teacherSoon')}</p>}
        </div>
      </div>
    </Screen>
  );
}
