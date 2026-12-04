import { test, expect } from '@playwright/test';
import { collectErrors } from './helpers.js';

// Guards against the class of break found earlier: something in the viewer's CSS/JS stops the real app from loading.
test('the real app loads (dev bypass, no sign-in) without page errors', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/?dev=#/image', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body && document.body.innerText.trim().length > 20, null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  expect(errors, errors.join('\n')).toEqual([]);
  await expect(page.locator('body')).not.toContainText('Clerk not configured');
});
