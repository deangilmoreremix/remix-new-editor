// Task 06: what the website profile (real Scrapling on a local fixture site) offers for the video, used from the real Personalization Modal.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, warmDevServer, watchNetwork } from './smart-speech-helpers.js';
import { startFixtureSite, scrapeWithScrapling, routeBackend, openModalStep1 } from './wave3-helpers.js';
const APP = process.env.APP || 'http://127.0.0.1:3223';
const OUT = process.env.SS_EVIDENCE_OUT || path.resolve('docs/evidence/smart-speech/wave4-website-personalization');
test.setTimeout(10 * 60 * 1000);
test('website headline, colors and description are offered, ticked by the person, and arrive in the Personalize step', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const site = await startFixtureSite();
  const profiles = { acme: await scrapeWithScrapling(site.base, 'acme') };
  const brand = profiles.acme.brand ?? profiles.acme.profile?.brand ?? {};
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  const net = watchNetwork(context);
  await disableTours(context); await warmDevServer(context, APP);
  await routeBackend(context, { base: site.base, profiles, shots: {} });
  const page = await context.newPage();
  await openModalStep1(page, APP);
  const root = page.locator('#remix-personalization-root');
  await root.locator('#guided-business-name-step1').fill('Acme Dental');
  await root.locator('#guided-business-website').fill(`${site.base}/acme/`);
  await root.getByRole('button', { name: /find business assets/i }).first().click();
  await root.locator('[data-testid="business-profile-panel"]').waitFor({ timeout: 120000 });
  await page.waitForTimeout(1500);

  // nothing is applied until the person asks: step 3 would be empty
  await root.getByRole('tab', { name: /^brand/i }).click();
  const colorBtn = root.locator('[data-testid="use-site-colors"]');
  await expect(colorBtn).toBeVisible();
  await root.getByRole('button', { name: /^use: gentle dental care/i }).click();
  await colorBtn.click();
  await expect(root.getByRole('button', { name: /^use: gentle dental care/i })).toContainText(/used/i);
  await expect(colorBtn).toContainText(/colors used/i);
  await root.getByRole('tab', { name: /^contact/i }).click();
  await root.getByRole('button', { name: 'Use as description' }).click();
  await page.screenshot({ path: path.join(OUT, '1-used-in-find-business.png') });

  const btn = (re) => root.getByRole('button', { name: re }).first();
  await root.locator('#guided-business-website').fill('acme-dental.test').catch(() => {});
  await btn(/^continue/i).click();
  await btn(/^continue/i).waitFor({ timeout: 30000 });
  await btn(/^continue/i).click();
  await root.locator('#guided-headline').waitFor({ timeout: 60000 });
  const result = {
    headline: await root.locator('#guided-headline').inputValue(),
    description: await root.locator('#guided-tagline').first().inputValue().catch(() => ''),
    primary: ((await root.locator('#guided-color-primary').innerText()) || '').trim(),
    siteBrand: { headline: brand.headline, primary: brand.primary_color },
  };
  await page.screenshot({ path: path.join(OUT, '2-personalize-step.png') });
  const hosts = net.seen; const paid = net.paid;
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ ...result, hosts: [...hosts].sort(), paid }, null, 2));
  console.log('[w4]', JSON.stringify(result));
  expect(result.headline).toBe('Gentle dental care for the whole family');
  expect(result.description).toContain('Family dental care in Springfield since 2009');
  expect(result.primary.toLowerCase()).toBe('#0b6e99');
  expect(paid).toEqual([]);
  await site.close();
});
