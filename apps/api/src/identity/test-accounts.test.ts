import { loadConfig } from '@mathpath/config';
import { TEST_ACCOUNT_HASHES, TEST_ACCOUNTS } from '@mathpath/db';
import { describe, expect, it } from 'vitest';
import { isTooSimplePin } from '../family/pin';
import { PasswordService } from './password.service';

/** The seeded test accounts (packages/db/src/seeds/test-accounts.ts) must let a tester sign in. */
describe('seeded test accounts', () => {
  const rules = loadConfig().auth.password;
  const service = new PasswordService(rules, { isBreached: async () => Promise.resolve(false) });

  it('store hashes of the published password and PIN, with the current parameters', async () => {
    expect(await service.verify(TEST_ACCOUNT_HASHES.password, TEST_ACCOUNTS.password)).toEqual({
      ok: true,
      needsRehash: false,
    });
    expect(await service.verify(TEST_ACCOUNT_HASHES.pin, TEST_ACCOUNTS.pin)).toEqual({
      ok: true,
      needsRehash: false,
    });
  });

  it('use a password and PIN the sign-up rules accept', async () => {
    await expect(
      service.assertAcceptable(TEST_ACCOUNTS.password, { phone: TEST_ACCOUNTS.parentPhone }),
    ).resolves.toBeUndefined();
    expect(isTooSimplePin(TEST_ACCOUNTS.pin)).toBe(false);
  });
});
