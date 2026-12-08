/**
 * Setup for web.activities.spec.ts: an admin imports the exercise fixture with
 * the real CLI and it is published. The viewport projects that depend on this
 * read the topic ids from ACTIVITIES_STATE.
 */
import { writeFileSync } from 'node:fs';
import { test as setup } from '@playwright/test';
import { ACTIVITIES_STATE, prepareActivities } from '../activities-fixture';

setup('import and publish one exercise per component', async ({ browser }) => {
  const topics = await prepareActivities(browser);
  writeFileSync(ACTIVITIES_STATE, JSON.stringify({ topics }));
});
