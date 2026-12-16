/* global URL, document, localStorage, window */
// Campaign tiers and the campaign-wide review, in the REAL studio in a REAL browser with the stand-in backend (nothing paid, nothing leaves localhost).
// 30 seeded contacts: a few not researched, one failed research, one with no website, one with a website that cannot be captured.
//   - the tier card says 30 contacts is tier 30 and lists the safety plan
//   - the review table lists every prospect with the right readiness; bulk approve takes exactly the ready ones
//   - an override and a "needs an asset" exception work on single rows
//   - the approvals reach the account tables through the existing sync (the stand-in table here, never the live one) and survive a reload
//   - the CSV and ZIP hold the approved prospects only, every row filed under its own contact
//   - generating the campaign again makes no new paid request and no duplicate output
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, savedDraft, stubDb, run, log, warmUp } from './studio.js';

const N = 30;
const IGNORABLE = /fonts\.(googleapis|gstatic)\.com|clerk\.|challenges\.cloudflare\.com/;
const NOT_RESEARCHED = ['c0003', 'c0004']; const FAILED_RESEARCH = 'c0005'; const NO_SITE = 'c0007'; const BROKEN_SITE = 'c0013';

const makeContacts = () => Array.from({ length: N }, (_, i) => {
  const id = `c${String(i).padStart(4, '0')}`;
  const c = { id, firstName: ['Ann', 'Bob', 'Cy', 'Dee', 'Eli', 'Fay'][i % 6], lastName: `Tester${i}`, email: `person${i}@acme-${i % 6}.test`, company: `Acme ${i % 6}`, website: `https://acme-${i % 6}.test` };
  if (id === NO_SITE) delete c.website;
  if (id === BROKEN_SITE) c.website = 'https://broken-review.test';
  return c;
});
/** What the person approved about each business in the Research card, seeded (the review reads exactly this). */
const makeResearch = (contacts) => Object.fromEntries(contacts.filter((c) => !NOT_RESEARCHED.includes(c.id)).map((c) => [c.id, {
  contactId: c.id, identity: c.website ? new URL(c.website).hostname : '', depth: 'quick', jobId: `job_${c.id}`, attempts: 1, startedAt: '2026-12-16T08:00:00.000Z', updatedAt: '2026-12-16T08:00:01.000Z',
  status: c.id === FAILED_RESEARCH ? 'failed' : 'complete', error: c.id === FAILED_RESEARCH ? 'robots.txt does not allow reading this site' : '', progress: null,
  snapshot: null, approved: c.id === FAILED_RESEARCH ? {} : { businessName: c.company, approvedAt: '2026-12-16T08:00:02.000Z' }, overrides: {}, rejectedAssets: [], selectedBackground: null,
}]));

test.describe('Video Outreach: campaign tiers and the campaign-wide review', () => {
  let tmp; let recording; let renderer;
  test.beforeAll(async ({ browser, baseURL }) => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-review-'));
    recording = makeRecording(tmp);
    renderer = await startSiteRenderer();
    await warmUp(browser, baseURL, { recording, sitePage: renderer.page });
  });
  test.afterAll(async () => { await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  test('30 contacts: tier card, review table, approvals saved to the account tables, export of approved rows only, and a second run adds nothing', async ({ browser, baseURL }) => {
    const contacts = makeContacts();
    const { context, page, backend, errors } = await openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page, draftExtra: { research: makeResearch(contacts) } });
    const { stats } = backend;
    try {
      // ---- the tier card (Prospects step)
      await page.getByRole('button', { name: /Prospects/ }).first().click();
      const tiers = page.locator('[data-outreach-tiers]');
      await expect(tiers).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('[data-outreach-tier][aria-current]')).toHaveAttribute('data-outreach-tier', '30');
      await expect(page.locator('[data-outreach-tier-summary]')).toContainText('30 contacts in this campaign: tier 30');
      const items = await page.locator('[data-outreach-tier-item]').evaluateAll((els) => els.map((e) => e.getAttribute('data-outreach-tier-item')));
      expect(items).toEqual(expect.arrayContaining(['size', 'reads', 'profiles', 'voice', 'thumbs', 'draft', 'space']));
      await expect(page.locator('[data-outreach-tier-over]')).toHaveCount(0);
      const planText = await tiers.innerText();
      log('tier card:', planText.replace(/\s+/g, ' ').slice(0, 420));

      // ---- generate the campaign
      await page.getByRole('button', { name: /Generate & share/ }).first().click();
      await expect(page.getByRole('button', { name: 'Generate campaign' })).toBeEnabled({ timeout: 30_000 });
      await run(page, 'Generate campaign', /Campaign published/);
      const first = await savedDraft(page);
      expect(first.campaign.links).toHaveLength(N);

      // ---- the review table: one row per prospect, readiness as the rules say
      const review = page.locator('[data-outreach-review]');
      await expect(review).toBeVisible();
      await expect(page.locator('[data-outreach-review-row]')).toHaveCount(N);
      const statusOf = (id) => page.locator(`[data-outreach-review-row="${id}"]`).getAttribute('data-status');
      for (const id of NOT_RESEARCHED) expect(await statusOf(id), id).toBe('missing');
      expect(await statusOf(FAILED_RESEARCH)).toBe('failed');
      expect(await statusOf(NO_SITE)).toBe('missing'); // shows the fallback website
      expect(await statusOf(BROKEN_SITE)).toBe('failed'); // its website could not be captured
      const ready = N - NOT_RESEARCHED.length - 3; // 25
      await expect(page.locator('[data-outreach-review-count="ready"]')).toHaveText(`${ready} ready`);
      expect(await page.locator('[data-outreach-review-row][data-status="ready"]').count()).toBe(ready);
      // filters
      await page.locator('[data-outreach-review-filter]').selectOption('failed');
      expect(await page.locator('[data-outreach-review-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-outreach-review-row')))).toEqual([FAILED_RESEARCH, BROKEN_SITE]);
      await page.locator('[data-outreach-review-filter]').selectOption('missing:profile');
      expect(await page.locator('[data-outreach-review-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-outreach-review-row')))).toEqual(NOT_RESEARCHED);
      await page.locator('[data-outreach-review-filter]').selectOption('all');

      // ---- bulk approve: exactly the ready rows
      await page.locator('[data-outreach-review-approve-all]').click();
      await expect(page.locator('[data-outreach-review-message]')).toContainText(`Approved ${ready} prospects`);
      expect(await page.locator('[data-outreach-review-row][data-status="approved"]').count()).toBe(ready);
      for (const id of [...NOT_RESEARCHED, FAILED_RESEARCH, NO_SITE, BROKEN_SITE]) expect(await statusOf(id), id).not.toBe('approved');

      // ---- an individual override: the fallback website is fine for this one, then approve it
      await page.locator(`[data-outreach-review-override="${NO_SITE}"]`).click();
      await page.locator('[data-outreach-review-field="note"]').fill('They have no website; the fallback is fine');
      await page.locator('[data-outreach-review-form="waive"] button[type=submit]').click();
      expect(await statusOf(NO_SITE)).toBe('ready');
      await page.locator(`[data-outreach-review-approve="${NO_SITE}"]`).click();
      expect(await statusOf(NO_SITE)).toBe('approved');
      // ---- an exception: the failed one needs an asset
      await page.locator(`[data-outreach-review-needs="${FAILED_RESEARCH}"]`).click();
      await page.locator('[data-outreach-review-field="assets"]').fill('website, logo');
      await page.locator('[data-outreach-review-form="asset"] button[type=submit]').click();
      expect(await statusOf(FAILED_RESEARCH)).toBe('needs-asset');
      const approvedIds = contacts.map((c) => c.id).filter((id) => ![...NOT_RESEARCHED, FAILED_RESEARCH, BROKEN_SITE].includes(id)); // 26
      expect(approvedIds).toHaveLength(ready + 1);

      // ---- saved in this browser (the draft) and sent to the account table through the existing sync (stand-in table)
      const local = await savedDraft(page);
      expect(contacts.filter((c) => local.research[c.id]?.review?.decision === 'approved').map((c) => c.id)).toEqual(approvedIds);
      expect(local.research[FAILED_RESEARCH].review.decision).toBe('needs-asset');
      await page.waitForFunction((n) => (window.__stubDb?.tables?.outreach_research_approvals || []).filter((r) => r.record?.review?.decision === 'approved').length === n, approvedIds.length, { timeout: 30_000, polling: 500 });
      const synced = await page.evaluate(() => window.__stubDb.tables.outreach_research_approvals.map((r) => ({ campaign: r.campaign_id, contact: r.contact_id, decision: r.record?.review?.decision || '' })));
      expect(new Set(synced.map((r) => r.campaign)).size).toBe(1);
      expect(synced.filter((r) => r.decision === 'approved').map((r) => r.contact).sort()).toEqual(approvedIds);
      expect(synced.some((r) => r.contact === FAILED_RESEARCH)).toBe(false); // failed research is never stored in the account (cloudSync.js stores finished research only)
      expect(synced.some((r) => NOT_RESEARCHED.includes(r.contact))).toBe(false);

      // ---- export: approved rows only, each filed under its own contact
      const csvDownload = page.waitForEvent('download');
      await page.locator('[data-outreach-review-csv]').click();
      const csvPath = path.join(tmp, 'approved.csv'); await (await csvDownload).saveAs(csvPath);
      const lines = fs.readFileSync(csvPath, 'utf8').trim().split('\r\n');
      expect(lines).toHaveLength(approvedIds.length + 1);
      const ids = lines.slice(1).map((l) => l.split(',')[0]);
      expect(ids).toEqual(approvedIds);
      const byContact = new Map(first.contacts.map((c) => [c.id, c]));
      for (const l of lines.slice(1)) {
        const cells = l.split(','); const c = byContact.get(cells[0]);
        expect(c, cells[0]).toBeTruthy();
        expect(new URL(cells[5]).searchParams.get('c'), `${cells[0]} link`).toBe(cells[0]); // the link names this contact
        expect(cells[4], `${cells[0]} email`).toBe(c.email); expect(cells[7]).toMatch(/\/__stub\/files\//); expect(cells[8]).toMatch(/\/__stub\/files\//);
        const lk = first.campaign.links.find((x) => x.contactId === cells[0]);
        expect(cells[7]).toBe(lk.thumbnailUrl); expect(cells[8]).toBe(lk.stillUrl);
      }
      for (const id of [...NOT_RESEARCHED, FAILED_RESEARCH, BROKEN_SITE]) expect(lines.join('\n')).not.toContain(`\n${id},`);
      const zipDownload = page.waitForEvent('download');
      await page.locator('[data-outreach-review-zip]').click();
      const zipPath = path.join(tmp, 'pack.zip'); await (await zipDownload).saveAs(zipPath);
      expect(execFileSync('unzip', ['-Z1', zipPath]).toString().split('\n').filter(Boolean).sort()).toEqual(['README.txt', 'approved-links.csv', 'media-references.json']);
      expect(execFileSync('unzip', ['-p', zipPath, 'approved-links.csv']).toString()).toBe(fs.readFileSync(csvPath, 'utf8'));
      const refs = JSON.parse(execFileSync('unzip', ['-p', zipPath, 'media-references.json']).toString());
      expect(refs.approved).toBe(approvedIds.length); expect(refs.of).toBe(N); expect(refs.prospects.map((p) => p['Contact ID'])).toEqual(approvedIds);

      // ---- every output belongs to its own contact (the studio's own module, in the page)
      const mapping = await page.evaluate(async () => { const m = await import('/src/lib/outreach/campaignReview.js'); return m.verifyContactMapping(JSON.parse(localStorage.getItem('outreach-draft-v1'))); });
      expect(mapping, JSON.stringify(mapping)).toMatchObject({ ok: true, problems: [] });
      // contacts with the same first name and company are given the same thumbnail file on purpose (one picture per distinct look): reported as shared, never as a mix-up
      for (const s of mapping.shared) { const a = byContact.get(s.contactId); const b = byContact.get(s.with); expect(a.firstName === b.firstName || a.company === b.company, `${s.contactId} ~ ${s.with}`).toBe(true); }
      log(`mapping ok; ${mapping.shared.length} thumbnail files reused between contacts with the same look`);
      expect(new Set(first.campaign.links.map((l) => l.contactId)).size).toBe(N);

      // ---- a reload keeps every decision (the draft is saved in this browser)
      await page.reload(); await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 });
      await page.getByRole('button', { name: /Generate & share/ }).first().click();
      await expect(page.locator('[data-outreach-review-row]')).toHaveCount(N);
      expect(await page.locator('[data-outreach-review-row][data-status="approved"]').count()).toBe(approvedIds.length);
      expect(await statusOf(FAILED_RESEARCH)).toBe('needs-asset');

      // ---- running the campaign again: nothing new is paid for, no duplicate output, every output still its own contact's
      const snap = { tts: stats.tts.length, lip: stats.lipsync.length, shots: stats.siteShots.length, errors: stats.siteShotErrors.length };
      await run(page, /Regenerate and republish/, /Campaign published/);
      const second = await savedDraft(page);
      expect(stats.tts.length).toBe(snap.tts); expect(stats.lipsync.length).toBe(snap.lip); expect(stats.siteShots.length).toBe(snap.shots);
      expect(second.campaign.links).toHaveLength(N); expect(new Set(second.campaign.links.map((l) => l.contactId)).size).toBe(N);
      expect(new Set(second.campaign.links.map((l) => l.link)).size).toBe(N); expect(second.campaign.id).toBe(first.campaign.id);
      const db1 = await stubDb(page); expect(db1.tables.published_videos).toBe(1); expect(db1.tables.outreach_prospects).toBe(N); // (the stand-in database restarts with the page: one video, one row per contact)
      for (const l of second.campaign.links) expect(new URL(l.link).searchParams.get('c')).toBe(l.contactId);
      const again = await page.evaluate(async () => { const m = await import('/src/lib/outreach/campaignReview.js'); const d = JSON.parse(localStorage.getItem('outreach-draft-v1')); const r = m.buildReview(d); return { mapping: m.verifyContactMapping(d), table: m.exportTable(d, r), counts: r.counts, links: d.campaign.links.map((l) => [l.contactId, l.thumbnailUrl]) }; });
      expect(again.mapping.ok).toBe(true);
      // a regenerated thumbnail makes the old approval stale: nothing exported points at a thumbnail that is no longer the prospect's own
      const thumbOf = new Map(again.links);
      for (const row of again.table.slice(1)) expect(row[7], row[0]).toBe(thumbOf.get(row[0]));
      expect(again.counts.approved + again.counts.changed).toBe(approvedIds.length);

      const leaks = stats.blocked.filter((b) => !IGNORABLE.test(b));
      expect(leaks, `blocked requests: ${[...new Set(leaks)].join(' | ')}`).toEqual([]);
      expect(errors, errors.join('\n')).toEqual([]);
      log(`tier 30; ${ready} ready of ${N}; ${approvedIds.length} approved; ${synced.length} research records in the account table; second run: 0 voices, 0 captures, ${again.counts.changed} approvals marked changed`);
    } finally { await context.close(); }
  });
});
