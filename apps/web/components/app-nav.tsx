'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { type NavItem, navFor } from '../lib/nav';
import { useI18n } from './i18n-provider';

/** Stroke icons, always next to a text label (UX §2: icons are paired with a label). */
const ICONS: Record<NavItem['icon'], ReactNode> = {
  path: (
    <>
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" />
    </>
  ),
  league: (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8" />
    </>
  ),
  children: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <circle cx="17" cy="9.5" r="2.5" />
      <path d="M3 20a6 6 0 0 1 12 0M15 20a4 4 0 0 1 6 0" />
    </>
  ),
  plan: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18M7 15h3" />
    </>
  ),
  pricing: (
    <>
      <path d="M20 12l-8 8-9-9V3h8z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </>
  ),
};

/**
 * Bottom navigation for students and parents (UX §3.1, §3.2): visible tabs,
 * one-hand reach, the current tab marked with aria-current.
 */
export function AppNav({ roles }: { roles: readonly string[] }) {
  const { t } = useI18n();
  const pathname = usePathname() ?? '';
  const items = navFor(roles);
  if (items.length < 2) return null;
  return (
    <nav className="tab-bar" aria-label={t('nav.label')}>
      {items.map((item) => {
        const current = item.match(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            className="tab"
            aria-current={current ? 'page' : undefined}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {ICONS[item.icon]}
            </svg>
            {t(item.label)}
          </Link>
        );
      })}
    </nav>
  );
}
