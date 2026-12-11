/* global document, localStorage, window */
// The speech coach in the REAL studio in a REAL browser (stand-in backend, nothing paid, nothing leaves localhost). The captions and the
// word times are seeded (Whisper itself is not run: its model is a download). What is checked is the coach: it reads the words, lists the
// problems, plays near one, cuts only what is ticked into the saved edit, and undoes it. Nothing is published and no dialog appears.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, savedDraft, log } from './studio.js';

const IGNORABLE = /fonts\.(googleapis|gstatic)\.com|clerk\.|challenges\.cloudflare\.com/;

// 12 words in a 6 second recording: "um" is the second word, and there is a 1.5 s pause after the eighth.
const WORDS = (() => {
  const text = 'so um I wanted to show you how it works for your team';
  let t = 0;
  return text.split(' ').map((w, i) => { t += i === 8 ? 1500 : 100; const s = t; t += 250; return { s, e: t, t: w }; });
})();

test.describe('Video Outreach: speech coach', () => {
  let tmp; let recording; let renderer;
  test.beforeAll(async () => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-speech-')); recording = makeRecording(tmp); renderer = await startSiteRenderer(); });
  test.afterAll(async () => { await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  test('lists the problems, plays near one, cuts only what is ticked, and undoes it', async ({ browser, baseURL }) => {
    const contacts = [{ id: 'c0', firstName: 'Ann', lastName: 'T', email: 'ann@co.test', company: 'Co', website: 'https://ok-0.test' }];
    const { context, page, errors, dialogs } = await openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page, draftExtra: { speechWords: WORDS } });
    const leaks = [];
    context.on('request', (r) => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !IGNORABLE.test(u.hostname)) leaks.push(u.hostname); });
    try {
      await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
      await page.locator('[data-editor-tool="captions"]').first().click({ timeout: 60_000 });
      const coach = page.locator('[data-speech-coach]');
      await expect(coach).toBeVisible();
      await expect(page.locator('[data-coach-pace]')).toHaveCount(0); // closed until asked for
      await coach.locator('[data-speech-coach-toggle]').click();

      await expect(page.locator('[data-coach-pace]')).toContainText('words/min');
      await expect(page.locator('[data-coach-fillers]')).toContainText('1');
      await expect(page.locator('[data-coach-pauses]')).toContainText('1 (1.5 s)');
      await expect(page.locator('[data-coach-mark]')).toHaveCount(2);
      const rows = page.locator('[data-coach-row]');
      await expect(rows).toHaveCount(2);
      await expect(page.locator('[data-coach-summary]')).toContainText('2 cuts');
      log('coach says:', (await coach.innerText()).replace(/\s+/g, ' ').slice(0, 420));

      // Play near the "um": the preview video moves there
      const before = await page.evaluate(() => document.querySelector('[data-editor-video] video')?.currentTime ?? -1);
      await rows.first().getByRole('button', { name: /Play near/ }).click();
      await expect.poll(() => page.evaluate(() => document.querySelector('[data-editor-video] video')?.currentTime ?? -1)).not.toBe(before);

      // Untick the pause, cut only the "um"
      await rows.nth(1).locator('input[type="checkbox"]').uncheck();
      await expect(page.locator('[data-coach-summary]')).toContainText('1 cut,');
      await page.locator('[data-coach-cut]').click();
      await expect(page.locator('[data-speech-coach] [role="status"]')).toContainText('Cut 1');
      const cut = await savedDraft(page);
      const cuts = cut.edit?.cuts || [];
      log('saved cuts:', JSON.stringify(cuts));
      expect(cuts).toHaveLength(1);
      const um = WORDS[1];
      expect(cuts[0][0]).toBeCloseTo(um.s / 1000, 1);
      expect(cuts[0][1]).toBeGreaterThan(um.e / 1000 - 0.01);
      expect(cuts[0][1]).toBeLessThanOrEqual(WORDS[2].s / 1000);

      // Undo puts the cut list back
      await page.locator('[data-coach-undo]').click();
      expect((await savedDraft(page)).edit?.cuts || []).toEqual([]);
      await expect(page.locator('[data-coach-undo]')).toBeDisabled();

      // Nothing was published, nothing was asked, and nothing left this computer
      expect((await savedDraft(page)).campaign || null).toBeNull();
      expect(dialogs).toEqual([]);
      expect(leaks).toEqual([]);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });

  test('captions made before the coach existed say so instead of guessing', async ({ browser, baseURL }) => {
    const contacts = [{ id: 'c0', firstName: 'Ann', lastName: 'T', email: 'ann@co.test', company: 'Co', website: 'https://ok-0.test' }];
    const { context, page, errors } = await openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page });
    try {
      await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
      await page.locator('[data-editor-tool="captions"]').first().click({ timeout: 60_000 });
      await page.locator('[data-speech-coach-toggle]').click();
      await expect(page.locator('[data-speech-coach]')).toContainText('before the coach existed');
      await expect(page.locator('[data-coach-pace]')).toHaveCount(0);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
  test('moves the captions and the saved word times together, and offers the two downloads', async ({ browser, baseURL }) => {
    const contacts = [{ id: 'c0', firstName: 'Ann', lastName: 'T', email: 'ann@co.test', company: 'Co', website: 'https://ok-0.test' }];
    const { context, page, errors, dialogs } = await openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page, draftExtra: { speechWords: WORDS } });
    try {
      await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
      await page.locator('[data-editor-tool="captions"]').first().click({ timeout: 60_000 });
      const before = await savedDraft(page);
      await page.locator('[data-captions-shift="500"]').click();
      const later = await savedDraft(page);
      expect(later.captions.lines[1].startMs).toBe(before.captions.lines[1].startMs + 500);
      expect(later.speechWords[0].s).toBe(before.speechWords[0].s + 500);
      await page.locator('[data-captions-shift="-500"]').click();
      await page.locator('[data-captions-shift="-500"]').click();
      const earlier = await savedDraft(page);
      expect(earlier.captions.lines[0].startMs).toBe(0); // a line never starts before the video
      expect(earlier.captions.lines[1].startMs).toBe(before.captions.lines[1].startMs - 500);
      // Both downloads are made in this browser: the original recording, and the sound alone as a .wav.
      await page.locator('[data-editor-tool="checks"]').first().click({ timeout: 10_000 });
      const [d1] = await Promise.all([page.waitForEvent('download', { timeout: 20_000 }), page.locator('[data-download-original]').first().click()]);
      expect(d1.suggestedFilename()).toMatch(/\.(webm|mp4)$/);
      const [d2] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('[data-download-wav]').first().click()]);
      expect(d2.suggestedFilename()).toMatch(/\.wav$/);
      const bytes = fs.readFileSync(await d2.path());
      expect(bytes.subarray(0, 4).toString()).toBe('RIFF');
      expect(bytes.length).toBeGreaterThan(1000);
      log('wav bytes', bytes.length, 'original', d1.suggestedFilename());
      // The sound check also reports how even the voice is.
      await page.locator('[data-sound-check-run]').click();
      await expect(page.locator('[data-outreach-sound-check] [role="status"]')).toContainText(/out of 100|no sound/, { timeout: 60_000 });
      log('sound check', (await page.locator('[data-outreach-sound-check] [role="status"]').innerText()).replace(/\s+/g, ' ').slice(0, 260));
      expect(errors).toEqual([]);
      expect(dialogs).toEqual([]);
    } finally { await context.close(); }
  });
});
