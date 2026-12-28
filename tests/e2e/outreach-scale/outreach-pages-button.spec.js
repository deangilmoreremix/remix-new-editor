/* global document, process */
// The Video Pages button inside the real Outreach studio (stand-in backend, nothing paid, nothing leaves localhost):
// it opens the full Video Pages window with THIS campaign's recording and contacts, not the newest thing in the history.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, savedDraft, log, warmUp } from './studio.js';

test.describe('Video Outreach: Video Pages button', () => {
  let tmp; let recording; let renderer;
  test.beforeAll(async ({ browser, baseURL }) => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-pages-btn-'));
    recording = makeRecording(tmp);
    renderer = await startSiteRenderer();
    await warmUp(browser, baseURL, { recording, sitePage: renderer.page });
  });
  test.afterAll(async () => { await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  const contacts = ['Ann', 'Bob'].map((firstName, i) => ({ id: `c${i}`, firstName, lastName: `Tester${i}`, email: `${firstName.toLowerCase()}@co-${i}.test`, company: `Co ${i}`, website: `https://co-${i}.example` }));

  test('opens Video Pages with this campaign recording and contacts, and closing returns to the campaign', async ({ browser, baseURL }) => {
    test.setTimeout(3 * 60_000);
    // A published campaign recording is an https address; the harness's own stand-in is http, which Video Pages (rightly) refuses.
    const videoUrl = 'https://cdn.example.test/campaign-recording.webm';
    const draftExtra = { video: { url: videoUrl, duration: 6, width: 640, height: 360, type: 'upload', hasAudio: true } };
    const { context, page, errors } = await openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page, draftExtra });
    try {
      await context.route('https://cdn.example.test/**', (route) => route.fulfill({ path: recording, contentType: 'video/webm' }));
      expect((await savedDraft(page))?.video?.url).toBe(videoUrl);
      const btn = page.locator('[data-studio-video-pages]').first();
      await expect(btn).toBeVisible();
      await btn.click();
      const picker = page.locator('[data-landing-picker]');
      await expect(picker).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      const info = await picker.evaluate((root) => ({
        text: root.innerText.slice(0, 600),
        videos: [...root.querySelectorAll('video')].map((v) => v.currentSrc || v.src || (v.querySelector('source') || {}).src || ''),
        buttons: [...root.querySelectorAll('button')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim()).filter(Boolean).slice(0, 40),
      }));
      log('picker text:', JSON.stringify(info.text));
      log('picker videos:', JSON.stringify(info.videos));
      log('picker buttons:', JSON.stringify(info.buttons));
      // this campaign's own recording is on the page (not "No video yet", not another creation from the history)
      expect(info.text).not.toContain('No video yet');
      expect(info.text).toContain('Ann Tester0');
      expect(info.text).toContain('Bob Tester1');
      expect(info.videos.some((v) => v.startsWith(videoUrl))).toBe(true);
      // closing the window returns to the same campaign, state untouched
      await picker.getByRole('button', { name: 'Close' }).first().click();
      await expect(picker).toHaveCount(0);
      expect((await savedDraft(page))?.video?.url).toBe(videoUrl);
      expect(errors.filter((e) => !/fonts\.(googleapis|gstatic)\.com|clerk\.|challenges\.cloudflare\.com/.test(e))).toEqual([]);
    } finally { await context.close(); }
  });

  // Step 01A: the same button, three open/close rounds in a row. Each round shows exactly one Video Pages window, closing it
  // leaves the campaign exactly as it was (same step on screen, same saved draft), and the browser console stays clean.
  test('opens and closes Video Pages three times without losing the campaign or logging errors', async ({ browser, baseURL }) => {
    test.setTimeout(4 * 60_000);
    const shots = process.env.OUTREACH_SHOTS_DIR || '';
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const videoUrl = 'https://cdn.example.test/campaign-recording.webm';
    const draftExtra = { video: { url: videoUrl, duration: 6, width: 640, height: 360, type: 'upload', hasAudio: true } };
    const { context, page, errors } = await openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page, draftExtra, deviceScaleFactor: 2 });
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
    const volatile = /^(updatedAt|savedAt|lastSavedAt)$/;
    const stable = (d) => JSON.stringify(d, (k, v) => (volatile.test(k) ? undefined : v));
    const studioText = () => page.evaluate(() => (document.querySelector('.studio-short-body') || document.body).innerText.replace(/\s+/g, ' ').trim());
    // Every wait here has its own limit, so a frozen page fails on the exact step instead of running out the whole test.
    const step = (what, promise, ms = 20_000) => { const t0 = Date.now(); let timer; return Promise.race([promise, new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`STUCK ${ms}ms at: ${what}`)), ms); })]).then((v) => { clearTimeout(timer); log(`  ${what} (${Date.now() - t0}ms)`); return v; }); };
    try {
      await context.route('https://cdn.example.test/**', (route) => route.fulfill({ path: recording, contentType: 'video/webm' }));
      const btn = page.locator('[data-studio-video-pages]').first();
      await expect(btn).toBeVisible();
      const picker = page.locator('[data-landing-picker]');
      // The studio's own Results card loads by itself after opening; compare only once it has settled, so that is not mistaken for lost work.
      await expect(page.locator('.studio-short-body')).not.toContainText('Loading…', { timeout: 30_000 });
      const draftBefore = stable(await savedDraft(page));
      const textBefore = await studioText();
      expect(textBefore.length).toBeGreaterThan(50);
      if (shots) await page.screenshot({ path: path.join(shots, '00-outreach-before.png') });
      for (let round = 1; round <= 3; round += 1) {
        log(`round ${round}`);
        const seen = consoleErrors.length;
        await step('click Video Pages', btn.click());
        await step('window visible', expect(picker).toBeVisible({ timeout: 30_000 }), 40_000);
        await step('exactly one window', expect(picker).toHaveCount(1));
        await step('this campaign contacts shown', expect(picker).toContainText('Ann Tester0'));
        await page.waitForTimeout(1200);
        if (shots) await step('screenshot open', page.screenshot({ path: path.join(shots, `0${round}a-video-pages-open.png`) }));
        await step('click Close', picker.getByRole('button', { name: 'Close' }).first().click());
        await step('window gone', expect(picker).toHaveCount(0));
        expect(stable(await step('read saved draft', savedDraft(page)))).toBe(draftBefore);
        expect(await step('read studio text', studioText())).toBe(textBefore);
        await step('button still visible', expect(btn).toBeVisible());
        if (shots) await step('screenshot closed', page.screenshot({ path: path.join(shots, `0${round}b-outreach-after-close.png`) }));
        log(`round ${round}: opened, closed, campaign unchanged; console lines during this round:`, JSON.stringify(consoleErrors.slice(seen).map((e) => e.slice(0, 90))));
      }
      // "Failed to load resource" lines are the stand-in backend refusing routes it does not serve; anything else is a real console error.
      const network = consoleErrors.filter((e) => /Failed to load resource/.test(e));
      log('network-only console lines:', network.length);
      const real = consoleErrors.filter((e) => !/Failed to load resource|fonts\.(googleapis|gstatic)\.com|clerk\.|challenges\.cloudflare\.com/.test(e));
      expect(real).toEqual([]);
      expect(errors.filter((e) => !/fonts\.(googleapis|gstatic)\.com|clerk\.|challenges\.cloudflare\.com/.test(e))).toEqual([]);
    } finally { await context.close(); }
  });
});
