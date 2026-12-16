/* global document */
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
});
