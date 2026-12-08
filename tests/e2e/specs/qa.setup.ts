/**
 * Setup for web.qa-recheck.spec.ts: the reviewed chapters 1 and 4 are checked,
 * dry-run, imported and imported again with the real CLI, then published, in
 * the local disposable database (qa-content.ts).
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { test as setup } from '@playwright/test';
import { prepareQa, QA_STATE } from '../qa-content';

setup('import the reviewed chapters 1 and 4 and publish them locally', async ({ browser }) => {
  setup.setTimeout(240_000);
  mkdirSync(dirname(QA_STATE), { recursive: true });
  await prepareQa(browser);
});
