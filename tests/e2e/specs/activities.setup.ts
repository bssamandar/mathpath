/**
 * Setup for web.activities.spec.ts: an admin imports the exercise fixture with
 * the real CLI and it is published. The viewport projects that depend on this
 * read the topic ids from ACTIVITIES_STATE.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { test as setup } from '@playwright/test';
import { ACTIVITIES_STATE, prepareActivities } from '../activities-fixture';

setup('import and publish one exercise per component', async ({ browser }) => {
  const topics = await prepareActivities(browser);
  mkdirSync(dirname(ACTIVITIES_STATE), { recursive: true });
  writeFileSync(ACTIVITIES_STATE, JSON.stringify({ topics }));
});
