/* global document, localStorage, window */
// The 30 thumbnail layouts inside the real Outreach studio (stand-in backend, nothing paid, nothing leaves localhost): the Layouts tab in the thumbnail
// designer, a layout drawn for the prospect shown, the reason a layout is refused when it is missing something, and "Make thumbnails" rendering each
// prospect's own layout picture.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, savedDraft, run, log, warmUp } from './studio.js';

const IGNORABLE = /fonts\.(googleapis|gstatic)\.com|clerk\.|challenges\.cloudflare\.com/;
const OUT = process.env.OUTREACH_LAYOUT_OUT || '';

test.describe('Video Outreach: thumbnail layouts', () => {
  let tmp; let recording; let renderer;
  test.beforeAll(async ({ browser, baseURL }) => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-layouts-studio-'));
    recording = makeRecording(tmp);
    renderer = await startSiteRenderer();
    await warmUp(browser, baseURL, { recording, sitePage: renderer.page });
  });
  test.afterAll(async () => { await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  const contacts = ['Ann', 'Bob', 'Cy'].map((firstName, i) => ({ id: `c${i}`, firstName, lastName: `Tester${i}`, email: `${firstName.toLowerCase()}@co-${i}.test`, company: `Co ${i}`, website: `https://ok-${i}.test` }));

  test('pick a layout, type its words, see why one is refused, make every prospect their own picture', async ({ browser, baseURL }) => {
    test.setTimeout(6 * 60_000);
    const { context, page, errors, dialogs } = await openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page });
    try {
      await page.getByRole('button', { name: /Generate & share/ }).first().click();
      await expect(page.getByRole('button', { name: 'Generate campaign' })).toBeEnabled({ timeout: 30_000 });
      await run(page, 'Generate campaign', /Campaign published/);
      const asked = dialogs.length;   // generating the campaign voices the greetings (a paid question, answered by the harness); everything below is free and must ask nothing

      await page.getByRole('button', { name: /^Thumbnail (Animated|Still)/ }).first().click({ timeout: 30_000 });
      const designer = page.locator('[data-thumb-designer]');
      await expect(designer).toBeVisible();
      await page.locator('[data-thumb-tab="layouts"]').click();

      // all thirty, plus the classic design
      const buttons = designer.locator('[data-thumb-layout]');
      await expect(buttons).toHaveCount(31);
      const status = designer.locator('[data-thumb-layout-status]');
      await expect(status).toHaveText('The classic design is used.');

      const canvas = designer.locator('[data-thumb-canvas]');
      const shoot = async (name) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await canvas.screenshot({ path: path.join(OUT, `studio-${name}.png`) }); } };
      const signature = async () => canvas.evaluate((c) => { const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h; });
      const classicSig = await signature();

      // a layout that needs an offer: refused until the offer is typed
      await designer.locator('[data-thumb-layout="offer"]').click();
      await expect(status).toContainText('needs an offer line');
      await expect(status).toContainText('classic design');
      const refusedSig = await signature();
      expect(refusedSig).toBe(classicSig);               // nothing was drawn: still the classic picture

      await designer.locator('[data-thumb-layout-text="offer"]').fill('New patient exam, $99');
      await expect(status).toContainText('is used for');
      await page.waitForTimeout(400);
      expect(await signature()).not.toBe(classicSig);    // the layout is on the canvas now
      await shoot('offer');

      // the QR layout is refused here: the studio makes a QR only for secure (https) links, and this test runs on http://127.0.0.1
      await designer.locator('[data-thumb-layout="qr"]').click();
      await expect(status).toContainText('QR');
      await designer.locator('[data-thumb-layout="greeting"]').click();
      await expect(status).toContainText('is used for');
      await page.waitForTimeout(400);
      await shoot('greeting');

      // a different prospect gets their own name on the same layout
      const greetingSig = await signature();
      await designer.locator('[data-thumb-who]').selectOption('c1');
      await page.waitForTimeout(600);
      expect(await signature()).not.toBe(greetingSig);

      // the choice is saved on the campaign
      const saved = await savedDraft(page);
      expect(saved.email.thumb.layout).toBe('greeting');
      expect(saved.email.thumb.layoutText.offer).toBe('New patient exam, $99');

      // make every prospect's picture with the layout
      await designer.locator('[data-thumb-layout="greeting"]').click();
      await designer.getByRole('button', { name: /thumbnails/i }).first().click();
      await page.waitForFunction(() => /Thumbnails ready/.test(document.body?.innerText || ''), null, { timeout: 4 * 60_000, polling: 400 });
      const after = await savedDraft(page);
      const urls = after.campaign.links.map((l) => l.thumbnailUrl);
      expect(urls.every(Boolean)).toBe(true);
      expect(new Set(urls).size).toBe(contacts.length);   // a layout shows the prospect's own name: no two pictures are shared
      log('layout thumbnails made for', urls.length, 'prospects, all different');

      expect(dialogs.length).toBe(asked);
      expect(errors.filter((e) => !IGNORABLE.test(e))).toEqual([]);
    } finally { await context.close(); }
  });
});
