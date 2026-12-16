/* global URL, document, localStorage, window */
// Try ONE prospect again, on its own (requirement 45), in the real studio with the stand-in backend (nothing paid, nothing leaves
// localhost). A prospect whose website could not be captured, or whose lip-sync failed, gets a "Try again" button of its own. It must
// redo only that prospect's part, charge nothing else, and leave every other prospect's link, thumbnail and result exactly as it was.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, savedDraft, stubDb, run, log, warmUp } from './studio.js';

const IGNORABLE = /fonts\.(googleapis|gstatic)\.com|clerk\.|challenges\.cloudflare\.com/;
const FIXED = /is fixed\./;
const DONE = /(is fixed\.|still did not finish)/;

test.describe('Video Outreach: trying one prospect again, on its own', () => {
  let tmp; let recording; let renderer;
  test.beforeAll(async ({ browser, baseURL }) => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-retry-'));
    recording = makeRecording(tmp);
    renderer = await startSiteRenderer();
    await warmUp(browser, baseURL, { recording, sitePage: renderer.page });
  });
  test.afterAll(async () => { await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  const people = ['Ann', 'Bob', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jon', 'Kit', 'Lee'];
  const contacts = (n, bad = {}) => people.slice(0, n).map((firstName, i) => ({
    id: `c${String(i).padStart(2, '0')}`, firstName, lastName: `Tester${i}`, email: `${firstName.toLowerCase()}@co-${i % 4}.test`, company: `Co ${i % 4}`,
    website: bad[i] || `https://ok-${i % 4}.test`,
  }));

  test('a broken website is captured again for that prospect only: free, one capture, nobody else changes', async ({ browser, baseURL }) => {
    // c03 and c05 each have their own website that cannot be captured (then they show the fallback site).
    const list = contacts(12, { 3: 'https://broken-a.test', 5: 'https://broken-b.test' });
    const { context, page, backend, errors, dialogs } = await openStudio(browser, baseURL, { contacts: list, recording, sitePage: renderer.page });
    const { stats, control } = backend;
    try {
      await page.getByRole('button', { name: /Generate & share/ }).first().click();
      await expect(page.getByRole('button', { name: 'Generate campaign' })).toBeEnabled({ timeout: 30_000 });
      await run(page, 'Generate campaign', /Campaign published/);

      // Needs attention: one row for each of the two, each with its own Try again
      const rows = page.locator('[data-outreach-attention-row]');
      await expect(rows).toHaveCount(2);
      expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-outreach-attention-row')))).toEqual(['c03', 'c05']);
      await expect(page.locator('[data-outreach-retry-prospect="c03"]')).toBeEnabled();

      const before = await savedDraft(page);
      const snap = { shots: stats.siteShots.length, errors: stats.siteShotErrors.length, tts: stats.tts.length, lip: stats.lipsync.length, files: stats.uploads, dialogs: dialogs.length };

      // c03's website starts working; try THAT prospect again
      control.fixedHosts.add('broken-a.test');
      await page.locator('[data-outreach-retry-prospect="c03"]').click();
      await page.waitForFunction(([was, re]) => {
        const d = JSON.parse(localStorage.getItem('outreach-draft-v1') || 'null');
        return d?.campaign?.publishedAt !== was && new RegExp(re).test(document.body?.innerText || '');
      }, [before.campaign.publishedAt, DONE.source], { timeout: 120_000, polling: 300 });
      expect(await page.evaluate(() => document.body.innerText)).toMatch(FIXED);
      const after = await savedDraft(page);

      // exactly one website was captured again; no voice, no lip-sync; no question asked (it is free)
      expect(stats.siteShots.length - snap.shots).toBe(1);
      expect(stats.siteShots.at(-1)).toBe('broken-a.test');
      expect(stats.siteShotErrors.length).toBe(snap.errors); // c05's site was not even tried
      expect(stats.tts.length).toBe(snap.tts);
      expect(stats.lipsync.length).toBe(snap.lip);
      expect(dialogs.length).toBe(snap.dialogs);

      // that prospect: now on their own website, with a new thumbnail
      const link = (d, id) => d.campaign.links.find((l) => l.contactId === id);
      expect(link(before, 'c03').site).toBe('fallback');
      expect(link(after, 'c03').site).toBe('own');
      expect(new URL(link(after, 'c03').link).searchParams.get('websiteShotUrl')).toBe(after.siteShots['https://broken-a.test/']);
      expect(link(after, 'c03').thumbnailUrl).toBeTruthy();
      expect(link(after, 'c03').thumbnailUrl).not.toBe(link(before, 'c03').thumbnailUrl);

      // everyone else: exactly as they were, thumbnail included, and only that prospect's thumbnail was made (a GIF and a still)
      for (const l of before.campaign.links.filter((x) => x.contactId !== 'c03')) expect(link(after, l.contactId), l.contactId).toEqual(l);
      expect(stats.uploads - snap.files).toBeLessThanOrEqual(3);
      expect(after.campaign.links).toHaveLength(12);
      expect((await stubDb(page)).tables.published_videos).toBe(1);

      // the list now shows only c05
      await expect(rows).toHaveCount(1);
      expect(await rows.first().getAttribute('data-outreach-attention-row')).toBe('c05');

      // c05's website still does not work: trying again says so, charges nothing, and changes nobody else
      const afterFirst = await savedDraft(page);
      await page.locator('[data-outreach-retry-prospect="c05"]').click();
      await page.waitForFunction(([was, re]) => {
        const d = JSON.parse(localStorage.getItem('outreach-draft-v1') || 'null');
        return d?.campaign?.publishedAt !== was && new RegExp(re).test(document.body?.innerText || '');
      }, [afterFirst.campaign.publishedAt, /still did not finish/.source], { timeout: 120_000, polling: 300 });
      const afterSecond = await savedDraft(page);
      expect(stats.tts.length).toBe(snap.tts);
      expect(stats.lipsync.length).toBe(snap.lip);
      expect(dialogs.length).toBe(snap.dialogs);
      for (const l of afterFirst.campaign.links.filter((x) => x.contactId !== 'c05')) expect(link(afterSecond, l.contactId), l.contactId).toEqual(l);
      await expect(rows).toHaveCount(1);

      const leaks = stats.blocked.filter((b) => !IGNORABLE.test(b));
      expect(leaks, `blocked requests: ${[...new Set(leaks)].join(' | ')}`).toEqual([]);
      expect(errors, errors.join('\n')).toEqual([]);
      log(`website retry: 1 capture, 0 voices, 0 lip-sync, ${stats.uploads - snap.files} files stored (a full run stores ${snap.files}), 0 questions; 11 other prospects unchanged`);
    } finally { await context.close(); }
  });

  test('a failed lip-sync is made again for that prospect only: one paid request, asked first, nobody else is charged', async ({ browser, baseURL }) => {
    const list = contacts(4);
    const { context, page, backend, errors, dialogs } = await openStudio(browser, baseURL, { contacts: list, lipsync: true, recording, sitePage: renderer.page });
    const { stats, control } = backend;
    try {
      control.lipsyncFailures = 1; // the first lip-sync request fails, like a busy model
      await page.getByRole('button', { name: /Generate & share/ }).first().click();
      await expect(page.getByRole('button', { name: 'Generate campaign' })).toBeEnabled({ timeout: 30_000 });
      await run(page, 'Generate campaign', /Campaign published/, 4 * 60_000);

      expect(stats.lipsync).toHaveLength(4); // one request per different greeting; one of them failed
      const rows = page.locator('[data-outreach-attention-row]');
      await expect(rows).toHaveCount(1);
      const failedId = await rows.first().getAttribute('data-outreach-attention-row');
      const before = await savedDraft(page);
      const link = (d, id) => d.campaign.links.find((l) => l.contactId === id);
      expect(link(before, failedId).lipsyncError).toBeTruthy();
      expect(before.campaign.links.filter((l) => l.lipsynced)).toHaveLength(3);
      const snap = { tts: stats.tts.length, lip: stats.lipsync.length, dialogs: dialogs.length, shots: stats.siteShots.length };

      await page.locator(`[data-outreach-retry-prospect="${failedId}"]`).click();
      await page.waitForFunction(([was, re]) => {
        const d = JSON.parse(localStorage.getItem('outreach-draft-v1') || 'null');
        return d?.campaign?.publishedAt !== was && new RegExp(re).test(document.body?.innerText || '');
      }, [before.campaign.publishedAt, DONE.source], { timeout: 180_000, polling: 300 });
      expect(await page.evaluate(() => document.body.innerText)).toMatch(FIXED);
      const after = await savedDraft(page);

      // asked first, in plain words: one paid lip-sync request, nobody else charged
      expect(dialogs.length - snap.dialogs).toBe(1);
      expect(dialogs.at(-1)).toMatch(/one paid lip-sync video request \(about \$0\.05\)/);
      expect(dialogs.at(-1)).toMatch(/Nobody else is charged/);
      expect(dialogs.at(-1)).not.toMatch(/speech request/); // the greeting was already voiced

      // exactly one new paid request; no voice, no website capture
      expect(stats.lipsync.length - snap.lip).toBe(1);
      expect(stats.tts.length).toBe(snap.tts);
      expect(stats.siteShots.length).toBe(snap.shots);

      // that prospect is now lip-synced and out of the list; everyone else is exactly as they were
      expect(link(after, failedId).lipsynced).toBe(true);
      expect(link(after, failedId).lipsyncError).toBeUndefined();
      for (const l of before.campaign.links.filter((x) => x.contactId !== failedId)) expect(link(after, l.contactId), l.contactId).toEqual(l);
      await expect(rows).toHaveCount(0);

      // the published video now plays the new clip for them, and still has everyone else's
      const project = JSON.stringify(await page.evaluate(() => window.__stubDb.tables.published_videos[0].project));
      for (const l of after.campaign.links) expect(project).toContain(`"${l.contactId}":{"url":`);

      const leaks = stats.blocked.filter((b) => !IGNORABLE.test(b));
      expect(leaks, `blocked requests: ${[...new Set(leaks)].join(' | ')}`).toEqual([]);
      expect(errors, errors.join('\n')).toEqual([]);
      log(`lip-sync retry: 1 paid request (asked first), 0 voices, 0 captures; 3 other prospects unchanged; the published video has all 4 clips`);
    } finally { await context.close(); }
  });
});
