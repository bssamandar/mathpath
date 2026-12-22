/**
 * Whether a side-menu item is the current page. The dashboard owns "/" only;
 * the content tree owns /content and every topic and question page under it.
 */
export function isCurrent(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/content') {
    return (
      pathname === '/content' ||
      pathname.startsWith('/topics/') ||
      pathname.startsWith('/questions/')
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
