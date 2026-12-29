'use client';

import { api, currentSession, forgetSession } from '@mathpath/client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { type MessageKey, t } from '../lib/i18n';
import { isCurrent } from '../lib/nav';

const STAFF = ['author', 'reviewer', 'admin'];

export interface Me {
  userId: string;
  roles: string[];
}

type Icon = 'home' | 'tree' | 'news' | 'users' | 'risk' | 'payments' | 'promo' | 'audit';

/** Stroke icons for the side menu; each sits next to its label. */
const ICONS: Record<Icon, ReactNode> = {
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  tree: <path d="M4 5h6M4 12h6M4 19h6M14 5h6M14 12h6M14 19h6" />,
  news: <path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20a6 6 0 0 1 12 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3 6" />
    </>
  ),
  risk: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 8v5M12 16v.5" />,
  payments: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18M7 15h3" />
    </>
  ),
  promo: (
    <>
      <path d="M20 12l-8 8-9-9V3h8z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </>
  ),
  audit: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4l3 2" />
    </>
  ),
};

interface Item {
  href: string;
  label: string;
  icon: Icon;
}

/**
 * Frame of every signed-in studio page: a dark side menu (it stacks above the
 * page on a narrow screen) and the page itself. Sends anyone who is not
 * signed in as staff to /login. The API checks every call anyway; this only
 * saves a screen full of 401s.
 */
export function StaffShell({ children }: { children: (me: Me) => ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    const session = currentSession();
    if (!session || !session.roles.some((r) => STAFF.includes(r))) router.replace('/login');
    else setMe(session);
  }, [router]);

  const signOut = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    forgetSession();
    router.replace('/login');
  };

  if (!me) return null;
  const main: Item[] = [
    { href: '/', label: t('nav.home'), icon: 'home' },
    { href: '/content', label: t('nav.tree'), icon: 'tree' },
    ...(me.roles.includes('admin') || me.roles.includes('reviewer')
      ? [{ href: '/news', label: t('nav.news'), icon: 'news' as const }]
      : []),
  ];
  const admin: Item[] = me.roles.includes('admin')
    ? [
        { href: '/users', label: t('nav.users'), icon: 'users' },
        { href: '/risk', label: t('nav.risk'), icon: 'risk' },
        { href: '/payments', label: t('nav.payments'), icon: 'payments' },
        { href: '/promo-codes', label: t('nav.promo'), icon: 'promo' },
        { href: '/audit', label: t('nav.audit'), icon: 'audit' },
      ]
    : [];
  const roleNames = me.roles
    .filter((r) => STAFF.includes(r))
    .map((r) => t(`role.${r}` as MessageKey))
    .join(' · ');

  const group = (title: string, items: Item[]) =>
    items.length > 0 && (
      <div className="nav-group">
        <p className="nav-group-title">{title}</p>
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="nav-item"
            aria-current={isCurrent(item.href, pathname) ? 'page' : undefined}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {ICONS[item.icon]}
            </svg>
            {item.label}
          </Link>
        ))}
      </div>
    );

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            >
              <path d="M4 18c3-1 4-5 8-6s5-5 8-6" />
            </svg>
          </span>
          <span>{t('app.title')}</span>
        </Link>
        <nav aria-label={t('nav.label')} className="side-nav">
          {group(t('nav.groupMain'), main)}
          {group(t('nav.groupAdmin'), admin)}
        </nav>
        <div className="me-card">
          <span className="me-avatar" aria-hidden="true">
            {roleNames.charAt(0)}
          </span>
          <span className="me-text">
            <span className="me-roles">{roleNames}</span>
            <span className="me-note">{t('shell.mfa')}</span>
          </span>
        </div>
        <button type="button" className="nav-item sign-out" onClick={() => void signOut()}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l4-4-4-4M14 12H4" />
          </svg>
          {t('nav.signOut')}
        </button>
      </aside>
      <main className="page">{children(me)}</main>
    </div>
  );
}
