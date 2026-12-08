/**
 * With interactive exercises off (the shipped setting), a learner sees none of
 * them, even published ones: the lesson has only its own steps. The API side
 * (404 on answers) is covered in apps/api/test/activities.e2e.test.ts.
 */
import { expect, test } from '@playwright/test';
import { newLearner, prepareActivities } from '../activities-fixture';
import { WEB_URL } from '../helpers';

test.skip(process.env.E2E_INTERACTIVE === 'on', 'this run has interactive exercises on');

test('published exercises stay hidden from learners while the feature is off', async ({
  browser,
  page,
}) => {
  const topics = await prepareActivities(browser);
  await newLearner(page);
  for (const slug of ['c-triangle-area', 'c-drag-drop', 'x-generated']) {
    const list = page.waitForResponse((r) => /\/topics\/[^/]+\/activities\?/.test(r.url()));
    await page.goto(`${WEB_URL}/learn/${topics[slug]}`);
    const reply = await list;
    expect(reply.status()).toBe(200);
    expect(((await reply.json()) as { items: unknown[] }).items).toEqual([]);
    // Only the lesson's own step (the final test); no exercise step is added.
    await expect(page.locator('ol.stepper li')).toHaveCount(1);
    await expect(page.locator('section.exercise')).toHaveCount(0);
  }
});
