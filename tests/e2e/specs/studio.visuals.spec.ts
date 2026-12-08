/**
 * Studio: an author builds an interactive exercise from a starter, sees the
 * picture and its problems while typing, looks at 20 variants in both
 * languages, saves a draft, sends it to review and publishes it.
 */
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  expectAccessible,
  importContent,
  STUDIO_URL,
  studioAdminSession,
  topicIdOf,
} from '../helpers';

const examples = fileURLToPath(new URL('../../../docs/guides/examples', import.meta.url));

test('an admin builds a generated exercise, previews 20 variants, reviews and publishes it', async ({
  browser,
}) => {
  const { page, phone } = await studioAdminSession(browser);
  importContent(phone, [resolve(examples, 'sample-chapter.json')]);
  const topicId = await topicIdOf('ordinary-fractions', 'adding-like-fractions');

  await page.goto(`${STUDIO_URL}/topics/${topicId}/visuals`);
  await expect(page.getByRole('heading', { name: 'Interaktiv mashqlar' })).toBeVisible();
  await page.getByRole('link', { name: 'Yangi mashq' }).click();

  // The starter is a triangle: its picture appears and the check passes.
  await expect(page.getByRole('heading', { name: 'Mashq muharriri' })).toBeVisible();
  await expect(page.locator('svg.drawing').first()).toBeVisible();
  await expect(page.getByText('Tekshiruvdan o‘tdi')).toBeVisible();

  // A wrong value is reported with its code, and saving is blocked.
  await page.getByLabel('base', { exact: true }).fill('-3');
  await expect(page.locator('ul.issues li.error').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Qoralamani saqlash' })).toBeDisabled();
  await page.getByLabel('base', { exact: true }).fill('8');
  await expect(page.getByRole('button', { name: 'Qoralamani saqlash' })).toBeEnabled();

  // Make it a generated exercise (format 2): numbers are drawn per learner.
  await page.getByLabel('Format').selectOption('2');
  await page.getByLabel('Rejim').selectOption('answer');
  // A new code each run, so the test also passes against a database it used before.
  await page
    .getByLabel('Mashq kodi (kichik harf, raqam, chiziqcha)')
    .fill(`tri-generated-${Date.now().toString(36)}`);
  await page
    .getByLabel('Savol matni (o‘zbekcha)')
    .fill('Asosi {b} sm, balandligi {h} sm. Yuzini toping.');
  await page
    .getByLabel('Savol matni (ruscha)')
    .fill('Основание {b} см, высота {h} см. Найдите площадь.');
  await page.locator('details summary').click();
  // A generated exercise is graded from responseSpec: the fixed answer goes.
  await page.getByLabel('expectedAnswer', { exact: true }).fill('');
  await page
    .getByLabel('variables', { exact: true })
    .fill('{"b":{"int":[4,12]},"h":{"int":[3,10]}}');
  await page.getByLabel('constraints', { exact: true }).fill('["mod(b * h, 2) == 0"]');
  await page
    .getByLabel('bindings', { exact: true })
    .fill('[{"path":"/base","expr":"b"},{"path":"/height","expr":"h"}]');
  await page
    .getByLabel('responseSpec', { exact: true })
    .fill('{"type":"numeric","expr":"b * h / 2","unit":"cm2"}');
  await expect(page.getByText('Tekshiruvdan o‘tdi')).toBeVisible();

  // 20 variants: the prompt follows the numbers in both languages, and the author sees the answer.
  await page.getByRole('button', { name: '20 variantni ko‘rish' }).click();
  await expect(page.locator('table.variants tr')).toHaveCount(20);
  const row = page.locator('table.variants tr').nth(4);
  const [seed, params, answer] = await row.locator('td').allTextContents();
  const [b, h] = [/b=(\d+)/.exec(params!)![1]!, /h=(\d+)/.exec(params!)![1]!];
  expect(Number(answer)).toBe((Number(b) * Number(h)) / 2);
  await row.getByRole('button').click();
  await expect(page.locator('.exercise .lead')).toHaveText(
    `Asosi ${b} sm, balandligi ${h} sm. Yuzini toping.`,
  );
  await page.getByLabel('Til').selectOption('ru');
  await expect(page.locator('.exercise .lead')).toHaveText(
    `Основание ${b} см, высота ${h} см. Найдите площадь.`,
  );
  expect(seed).toBe('v2-4');

  // A wrong answer formula is caught on every draw.
  await page
    .getByLabel('responseSpec', { exact: true })
    .fill('{"type":"numeric","expr":"b * h","unit":"cm2"}');
  await expect(page.getByText('BINDING_ANSWER_MISMATCH').first()).toBeVisible();
  await page
    .getByLabel('responseSpec', { exact: true })
    .fill('{"type":"numeric","expr":"b * h / 2","unit":"cm2"}');
  await expect(page.getByText('Tekshiruvdan o‘tdi')).toBeVisible();
  await expectAccessible(page);

  // Draft, review, publish: the admin may review their own work while adminSelfReview is on.
  await page.getByRole('button', { name: 'Qoralamani saqlash' }).click();
  await page.waitForURL(/\/visuals\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'Tekshiruvga yuborish' }).click();
  await expect(page.locator('.statusbar')).toContainText('Tekshiruvda');
  await page.getByRole('button', { name: 'Tasdiqlash' }).click();
  await expect(page.locator('.statusbar')).toContainText('Tasdiqlangan');
  await page.getByRole('button', { name: 'Nashr qilish' }).click();
  await expect(page.locator('.statusbar')).toContainText('Nashr qilingan');
  await expect(
    page.getByText('"published" holatida').or(page.getByText('o‘zgartirib bo‘lmaydi')),
  ).toBeVisible();
});
