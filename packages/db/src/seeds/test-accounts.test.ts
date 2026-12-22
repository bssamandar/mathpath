import type { Kysely } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../schema';
import { createTestDb } from '../testing';
import { TEST_ACCOUNT_IDS, TEST_ACCOUNTS, seedTestAccounts } from './test-accounts';

let db: Kysely<Database>;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.destroy();
});

describe('seedTestAccounts', () => {
  it('creates a parent with two children, one subscribed, and an admin', async () => {
    expect(await seedTestAccounts(db)).toBe(4);

    const roles = await db
      .selectFrom('user_roles')
      .select(['user_id', 'role'])
      .orderBy('role')
      .execute();
    const rolesOf = (id: string) => roles.filter((r) => r.user_id === id).map((r) => r.role);
    expect(rolesOf(TEST_ACCOUNT_IDS.admin)).toEqual(['admin', 'author', 'reviewer']);
    expect(rolesOf(TEST_ACCOUNT_IDS.parent)).toEqual(['parent']);

    const children = await db
      .selectFrom('family_codes as f')
      .innerJoin('parent_child_links as l', 'l.parent_id', 'f.parent_id')
      .innerJoin('student_profiles as p', 'p.user_id', 'l.child_id')
      .select(['p.nickname', 'p.nickname_status'])
      .where('f.code', '=', TEST_ACCOUNTS.familyCode)
      .orderBy('p.nickname')
      .execute();
    expect(children).toEqual([
      { nickname: 'Ali', nickname_status: 'approved' },
      { nickname: 'Laylo', nickname_status: 'approved' },
    ]);

    const members = await db
      .selectFrom('subscription_members as m')
      .innerJoin('subscriptions as s', 's.id', 'm.subscription_id')
      .select(['m.student_id', 's.status'])
      .execute();
    expect(members).toEqual([{ student_id: TEST_ACCOUNT_IDS.children[0], status: 'active' }]);
  });

  it('is idempotent', async () => {
    await seedTestAccounts(db);
    expect(await seedTestAccounts(db)).toBe(0);
    const count = await db
      .selectFrom('users')
      .select(db.fn.countAll().as('n'))
      .executeTakeFirstOrThrow();
    expect(Number(count.n)).toBe(4);
  });
});
