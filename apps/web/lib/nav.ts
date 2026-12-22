import type { MessageKey } from './i18n';

/** One tab of the bottom navigation (UX §3.1 student, §3.2 parent). */
export interface NavItem {
  href: string;
  label: MessageKey;
  icon: 'path' | 'league' | 'children' | 'plan' | 'pricing';
  /** Whether this tab is the current one for a path. */
  match(pathname: string): boolean;
}

const under = (prefix: string) => (pathname: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

const STUDENT: NavItem[] = [
  {
    href: '/student',
    label: 'nav.path',
    icon: 'path',
    // A lesson, course or review belongs to the path.
    match: (p) => ['/student', '/course', '/learn', '/review'].some((x) => under(x)(p)),
  },
  { href: '/league', label: 'nav.league', icon: 'league', match: under('/league') },
];

const PARENT: NavItem[] = [
  {
    href: '/parent',
    label: 'nav.children',
    icon: 'children',
    match: (p) => under('/parent')(p) && !under('/parent/plan')(p),
  },
  { href: '/parent/plan', label: 'nav.plan', icon: 'plan', match: under('/parent/plan') },
  { href: '/pricing', label: 'nav.pricing', icon: 'pricing', match: under('/pricing') },
];

/**
 * Tabs for the signed-in roles. A parent sees the family tabs (a parent who is
 * also a student still starts at /parent, as homeFor does); a student only the
 * learning tabs, so a child never lands on billing.
 */
export function navFor(roles: readonly string[]): NavItem[] {
  if (roles.includes('parent')) return PARENT;
  if (roles.includes('student')) return STUDENT;
  return [];
}
