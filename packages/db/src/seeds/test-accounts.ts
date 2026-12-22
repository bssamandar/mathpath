/**
 * Test accounts for development, staging and usability tests, so a tester can
 * sign in without SMS codes or a real card.
 *
 * | Who                  | Sign in with                                        |
 * | -------------------- | --------------------------------------------------- |
 * | Parent               | +998 90 000 00 01 / Test-Parol-2026                 |
 * | Student "Ali" (paid) | family code MATHTEST, nickname Ali, PIN 2580        |
 * | Student "Laylo"      | family code MATHTEST, nickname Laylo, PIN 2580      |
 * | Staff (admin)        | +998 90 000 00 09 / Test-Parol-2026, then 2FA setup |
 *
 * Ali is on an active family subscription, so every topic is open; Laylo has
 * none, so the free limits and the paywall can be tested. The admin also has
 * the author and reviewer roles; the studio asks for an authenticator app on
 * the first sign-in.
 *
 * Run with `pnpm db:seed` (after the demo content). It is idempotent: fixed
 * IDs, and existing rows are left alone. The passwords are public, so the CLI
 * refuses NODE_ENV=production, as for the demo content.
 */
import type { Kysely } from 'kysely';
import type { Database } from '../schema';

/** The credentials, for scripts, tests and the guide. */
export const TEST_ACCOUNTS = {
  password: 'Test-Parol-2026',
  pin: '2580',
  familyCode: 'MATHTEST',
  parentPhone: '+998900000001',
  adminPhone: '+998900000009',
  children: ['Ali', 'Laylo'],
} as const;

/** Fixed IDs so tests and scripts can refer to the accounts. */
export const TEST_ACCOUNT_IDS = {
  parent: '01936a00-0000-7000-8000-0000000000a1',
  admin: '01936a00-0000-7000-8000-0000000000a9',
  children: ['01936a00-0000-7000-8000-0000000000b1', '01936a00-0000-7000-8000-0000000000b2'],
  consents: ['01936a00-0000-7000-8000-0000000000c1', '01936a00-0000-7000-8000-0000000000c2'],
  subscription: '01936a00-0000-7000-8000-0000000000d1',
} as const;

/**
 * Argon2id hashes of TEST_ACCOUNTS.password and .pin with the parameters in
 * config/auth.yaml (m=65536, t=3, p=1). Precomputed so this package needs no
 * Argon2 dependency; if the parameters change, the API rehashes the password
 * on the next sign-in.
 */
export const TEST_ACCOUNT_HASHES = {
  password:
    '$argon2id$v=19$m=65536,t=3,p=1$rA0QJXR3BTWWlJ7T8s05dA$KJBA6zc9V1uwuR8qWS1V7DNcHiK0EMtvuOImbpI2Dqo',
  pin: '$argon2id$v=19$m=65536,t=3,p=1$4pplgoBA8SUbgK+j377tqA$uUtYqk1YSCj196k6ouJxDrrzb+faQD3Q9QHtV4HHe8w',
} as const;
const PASSWORD_HASH = TEST_ACCOUNT_HASHES.password;
const PIN_HASH = TEST_ACCOUNT_HASHES.pin;

/** The terms version the web app shows (apps/web/lib/legal.ts). */
const TERMS_VERSION = '2026-11';

/**
 * Creates the test accounts that do not exist yet.
 * @returns How many accounts were created (0 on a second run).
 */
export async function seedTestAccounts(db: Kysely<Database>, now = new Date()): Promise<number> {
  return db.transaction().execute(async (trx) => {
    const existing = await trx
      .selectFrom('users')
      .select('id')
      .where('id', 'in', [TEST_ACCOUNT_IDS.parent, TEST_ACCOUNT_IDS.admin])
      .execute();
    const has = new Set(existing.map((row) => row.id));
    let created = 0;

    const adult = (id: string, phone: string, firstName: string, lastName: string) => ({
      id,
      phone_e164: phone,
      phone_verified_at: now,
      password_hash: PASSWORD_HASH,
      first_name: firstName,
      last_name: lastName,
      terms_version: TERMS_VERSION,
      terms_accepted_at: now,
    });

    if (!has.has(TEST_ACCOUNT_IDS.admin)) {
      await trx
        .insertInto('users')
        .values(adult(TEST_ACCOUNT_IDS.admin, TEST_ACCOUNTS.adminPhone, 'Test', 'Admin'))
        .execute();
      await trx
        .insertInto('user_roles')
        .values(
          (['admin', 'author', 'reviewer'] as const).map((role) => ({
            user_id: TEST_ACCOUNT_IDS.admin,
            role,
          })),
        )
        .execute();
      created += 1;
    }

    if (!has.has(TEST_ACCOUNT_IDS.parent)) {
      await trx
        .insertInto('users')
        .values(adult(TEST_ACCOUNT_IDS.parent, TEST_ACCOUNTS.parentPhone, 'Test', 'Ota-ona'))
        .execute();
      await trx
        .insertInto('user_roles')
        .values({ user_id: TEST_ACCOUNT_IDS.parent, role: 'parent' })
        .execute();
      await trx
        .insertInto('family_codes')
        .values({ parent_id: TEST_ACCOUNT_IDS.parent, code: TEST_ACCOUNTS.familyCode })
        .execute();
      created += 1;

      for (const [i, nickname] of TEST_ACCOUNTS.children.entries()) {
        const childId = TEST_ACCOUNT_IDS.children[i]!;
        const consentId = TEST_ACCOUNT_IDS.consents[i]!;
        await trx
          .insertInto('users')
          .values({ id: childId, first_name: nickname, created_at: now, updated_at: now })
          .execute();
        await trx
          .insertInto('user_roles')
          .values({ user_id: childId, role: 'student', granted_by: TEST_ACCOUNT_IDS.parent })
          .execute();
        await trx
          .insertInto('student_profiles')
          .values({
            user_id: childId,
            nickname,
            nickname_status: 'approved',
            grade: 5,
            pin_hash: PIN_HASH,
          })
          .execute();
        await trx
          .insertInto('consents')
          .values({
            id: consentId,
            parent_id: TEST_ACCOUNT_IDS.parent,
            child_id: childId,
            policy_version: TERMS_VERSION,
            scopes: ['learning', 'leaderboard'],
            method: 'otp_confirmed',
            evidence: { testAccount: true },
            granted_at: now,
          })
          .execute();
        await trx
          .insertInto('parent_child_links')
          .values({ parent_id: TEST_ACCOUNT_IDS.parent, child_id: childId, consent_id: consentId })
          .execute();
        created += 1;
      }

      // A year of the family plan for Ali only (config/billing.yaml), with no order:
      // granted, not bought, so it never appears in payment reconciliation.
      const end = new Date(now);
      end.setFullYear(end.getFullYear() + 1);
      await trx
        .insertInto('subscriptions')
        .values({
          id: TEST_ACCOUNT_IDS.subscription,
          owner_id: TEST_ACCOUNT_IDS.parent,
          plan_code: 'family_annual',
          status: 'active',
          seats: 4,
          price_tiyin: 0,
          current_period_start: now,
          current_period_end: end,
        })
        .execute();
      await trx
        .insertInto('subscription_members')
        .values({
          subscription_id: TEST_ACCOUNT_IDS.subscription,
          student_id: TEST_ACCOUNT_IDS.children[0],
        })
        .execute();
    }
    return created;
  });
}
