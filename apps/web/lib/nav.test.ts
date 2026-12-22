import { describe, expect, it } from 'vitest';
import { navFor } from './nav';

describe('bottom navigation', () => {
  it('gives parents the family tabs and students the learning tabs', () => {
    expect(navFor(['parent']).map((i) => i.href)).toEqual(['/parent', '/parent/plan', '/pricing']);
    expect(navFor(['student']).map((i) => i.href)).toEqual(['/student', '/league']);
    expect(navFor(['parent', 'student'])[0]?.href).toBe('/parent');
    expect(navFor(['teacher'])).toEqual([]);
  });

  it('marks the tab of nested pages', () => {
    const [path, league] = navFor(['student']);
    expect(path?.match('/learn/abc')).toBe(true);
    expect(path?.match('/league')).toBe(false);
    expect(league?.match('/league')).toBe(true);
    const [children, plan] = navFor(['parent']);
    expect(children?.match('/parent/report/x')).toBe(true);
    expect(children?.match('/parent/plan')).toBe(false);
    expect(plan?.match('/parent/plan')).toBe(true);
  });
});
