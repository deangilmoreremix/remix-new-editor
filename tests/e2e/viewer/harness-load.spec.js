import { test, expect } from '@playwright/test';
import { collectErrors, openHarness } from './helpers.js';

test('the harness loads the real components and stylesheets', async ({ page }) => {
  const errors = collectErrors(page);
  await openHarness(page);
  expect(await page.evaluate(() => Object.keys(window.h).sort())).toContain('openModal');
  expect(errors, errors.join('\n')).toEqual([]);
});
