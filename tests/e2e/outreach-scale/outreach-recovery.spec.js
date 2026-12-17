/* global document, localStorage, window, indexedDB */
// An interrupted recording, in the REAL studio in a REAL browser with a fake camera and microphone (Chromium's own test devices, nothing
// real is used): record, refresh the page while the recording is still running, and the studio offers to recover the unfinished
// recording from the pieces kept in this browser's IndexedDB. Recover puts it in as the campaign video; Discard deletes it.
// The stand-in backend (backend.js) answers every network call, so nothing is paid and nothing leaves localhost.
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, savedDraft, log } from './studio.js';

const PREFIX = 'smartvideo-rec-journal-v1';

/** What the recovery journal holds right now: { metas, chunks } (keys of the studio's own IndexedDB; never creates the database). */
const journal = (page) => page.evaluate((prefix) => new Promise((resolve) => {
  indexedDB.databases().then((list) => {
    if (!list.some((d) => d.name === 'keyval-store')) return resolve({ metas: [], chunks: 0 });
    const open = indexedDB.open('keyval-store');
    open.onerror = () => resolve({ metas: [], chunks: 0 });
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('keyval')) { db.close(); return resolve({ metas: [], chunks: 0 }); }
      const st = db.transaction('keyval').objectStore('keyval');
      const keys = st.getAllKeys();
      keys.onsuccess = () => {
        const mine = keys.result.filter((k) => String(k).startsWith(prefix));
        const metas = mine.filter((k) => String(k).includes(':meta:'));
        const vals = metas.map((k) => new Promise((r) => { const g = st.get(k); g.onsuccess = () => r(g.result); g.onerror = () => r(null); }));
        Promise.all(vals).then((v) => { db.close(); resolve({ metas: v.filter(Boolean).map((m) => ({ prefix: m.prefix, chunks: m.chunks, bytes: m.bytes })), chunks: mine.length - metas.length }); });
      };
    };
  });
}), PREFIX);

test.describe('Video Outreach: recovering an interrupted recording', () => {
  let tmp; let recording; let renderer; let browser;
  test.beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-recovery-'));
    recording = makeRecording(tmp);
    renderer = await startSiteRenderer();
    // Chromium's built-in fake camera and microphone, with the permission box answered automatically.
    browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  });
  test.afterAll(async () => { await browser?.close(); await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  const open = (baseURL) => openStudio(browser, baseURL, { contacts: [{ id: 'c0', firstName: 'Ann', lastName: 'T', email: 'a@co.test', company: 'Co', website: 'https://ok-0.test' }], recording, sitePage: renderer.page });

  /** Start a camera recording in the studio's recorder and wait until several pieces are safely kept. Leaves it recording. */
  async function recordSomething(page) {
    await page.evaluate(() => localStorage.setItem('recorder-countdown', '0'));
    await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
    await page.locator('[data-editor-record="camera"]').dispatchEvent('click'); // the studio banner overlaps it in this viewport
    await page.locator('[data-action="start"]').click({ timeout: 60_000 });
    await expect(page.locator('[data-action="stop"]')).toBeVisible({ timeout: 90_000 }); // a cold dev server can be slow to load the recorder
    // Pieces are kept every 3 seconds: wait for at least two.
    await expect.poll(async () => (await journal(page)).metas[0]?.chunks || 0, { timeout: 30_000, intervals: [500] }).toBeGreaterThanOrEqual(2);
  }

  test('a refresh in the middle of a recording offers to recover it, and Recover brings it back as the campaign video', async ({ baseURL }) => {
    const { context, page, errors } = await open(baseURL);
    try {
      const before = (await savedDraft(page)).video.url;
      await recordSomething(page);
      const kept = await journal(page);
      log('kept before the refresh:', JSON.stringify(kept));
      expect(kept.metas[0].prefix).toBe('webcam'); expect(kept.chunks).toBeGreaterThanOrEqual(2); expect(kept.metas[0].bytes).toBeGreaterThan(1000);

      // The interruption: the page is reloaded while the recorder is still running.
      await page.reload();
      await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 });

      // The pieces are still there, the studio offers the unfinished recording (after it has been quiet for a few seconds, so a take that
      // is still being recorded in another tab is not offered), with its length and size.
      const offer = page.locator('[data-outreach-recovery]');
      await expect(offer).toBeVisible({ timeout: 90_000 });
      const text = (await offer.innerText()).replace(/\s+/g, ' ');
      log('offer:', text);
      expect(text).toMatch(/Unfinished recording found/);
      expect(text).toMatch(/Camera recording from .* about \d+:\d\d long, [\d.]+ MB/);
      await expect(offer.getByRole('button', { name: 'Recover unfinished recording' })).toBeVisible();
      await expect(offer.getByRole('button', { name: 'Discard' })).toBeVisible();

      await offer.getByRole('button', { name: 'Recover unfinished recording' }).click();
      await expect.poll(async () => (await savedDraft(page))?.video?.url, { timeout: 120_000, intervals: [500] }).not.toBe(before);
      const d = await savedDraft(page);
      log('video after recovery:', JSON.stringify(d.video));
      expect(d.video.type).toBe('camera'); expect(d.video.duration).toBeGreaterThanOrEqual(1);
      await expect(page.locator('[data-outreach-recovery]')).toHaveCount(0);
      await expect.poll(async () => (await journal(page)).metas.length, { timeout: 15_000 }).toBe(0); // the pieces are deleted once saved
      expect((await journal(page)).chunks).toBe(0);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });

  test('Discard deletes the unfinished recording; a recording that was finished and used leaves nothing to recover', async ({ baseURL }) => {
    const { context, page, errors } = await open(baseURL);
    try {
      // 1) interrupted, then discarded (a confirmation first)
      await recordSomething(page);
      await page.reload();
      await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 });
      const offer = page.locator('[data-outreach-recovery]');
      await expect(offer).toBeVisible({ timeout: 90_000 });
      await offer.getByRole('button', { name: 'Discard' }).click();
      await page.locator('[data-outreach-ask]').getByRole('button', { name: 'Discard it' }).click();
      await expect(page.locator('[data-outreach-recovery]')).toHaveCount(0);
      await expect.poll(async () => (await journal(page)).chunks, { timeout: 15_000 }).toBe(0);
      expect((await journal(page)).metas).toEqual([]);

      // 2) finished and used: nothing is left behind, so a refresh offers nothing
      await recordSomething(page);
      await page.locator('[data-action="stop"]').click();
      await page.locator('[data-action="use-recording"]').click({ timeout: 60_000 });
      await expect.poll(async () => (await journal(page)).chunks, { timeout: 60_000, intervals: [500] }).toBe(0);
      expect((await journal(page)).metas).toEqual([]);
      await page.reload();
      await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 });
      await page.waitForTimeout(3000);
      await expect(page.locator('[data-outreach-recovery]')).toHaveCount(0);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
});
