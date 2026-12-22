'use client';

import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { LOCALE_NAMES, LOCALES } from '../lib/i18n';
import { useI18n } from './i18n-provider';

/**
 * Page frame: brand and language switcher on top, one column, readable width (UX §2).
 * Without a title the page writes its own h1.
 */
export function Screen({
  title,
  languages = true,
  children,
}: {
  title?: string;
  languages?: boolean;
  children: ReactNode;
}) {
  return (
    <main className="screen">
      <div className="topline">
        <span className="brand">
          <BrandMark />
          MathPath
        </span>
        {languages && <LanguageSwitcher />}
      </div>
      {title && <h1>{title}</h1>}
      {children}
    </main>
  );
}

/** The logo square: a path between two points. Decorative; the name is written next to it. */
export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      >
        <path d="M4 18c3-1 4-5 8-6s5-5 8-6" />
        <circle cx="4" cy="18" r="1.6" fill="currentColor" />
        <circle cx="20" cy="6" r="1.6" fill="currentColor" />
      </svg>
    </span>
  );
}

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();
  return (
    <nav className="languages" aria-label={t('language.label')}>
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          className="pill"
          aria-pressed={code === locale}
          onClick={() => setLocale(code)}
        >
          {LOCALE_NAMES[code]}
        </button>
      ))}
    </nav>
  );
}

export function Button({
  variant = 'primary',
  busy = false,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary';
  busy?: boolean;
}) {
  return (
    <button
      {...props}
      className={`button ${variant}`}
      disabled={busy || props.disabled}
      aria-busy={busy}
    >
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  variant = 'primary',
  children,
}: {
  href: string;
  variant?: 'primary' | 'secondary';
  children: ReactNode;
}) {
  return (
    <Link href={href} className={`button ${variant}`}>
      {children}
    </Link>
  );
}

/** An error announced to screen readers as soon as it appears (WCAG, UX §7). */
export function ErrorText({ message }: { message: string | null }) {
  return (
    <p className="error" role="alert" aria-live="assertive">
      {message ?? ''}
    </p>
  );
}
