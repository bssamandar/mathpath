import { describe, expect, it } from 'vitest';
import { isCurrent } from './nav';

describe('side menu', () => {
  it('gives "/" to the dashboard alone', () => {
    expect(isCurrent('/', '/')).toBe(true);
    expect(isCurrent('/', '/topics/abc')).toBe(false);
    expect(isCurrent('/', '/users')).toBe(false);
  });

  it('gives topic and question pages to the content tree', () => {
    expect(isCurrent('/content', '/content')).toBe(true);
    expect(isCurrent('/content', '/topics/abc')).toBe(true);
    expect(isCurrent('/content', '/questions/abc')).toBe(true);
    expect(isCurrent('/content', '/')).toBe(false);
  });

  it('matches a section and the pages under it only', () => {
    expect(isCurrent('/risk', '/risk')).toBe(true);
    expect(isCurrent('/promo-codes', '/promo-codes/new')).toBe(true);
    expect(isCurrent('/users', '/users-old')).toBe(false);
  });
});
