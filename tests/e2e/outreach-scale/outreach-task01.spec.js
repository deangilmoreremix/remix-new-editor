/* global document, window, localStorage, URL */
// Task 01 (steps 01B to 01J): the Video Outreach studio on the existing Video Pages pieces, in a real browser.
// Stand-in backend, nothing paid, nothing leaves localhost. Each test names the step it proves.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, savedDraft, log, warmUp, HTTPS_ORIGIN } from './studio.js';

const IGNORE = /fonts\.(googleapis|gstatic)\.com|clerk\.|challenges\.cloudflare\.com/;
const contacts = [
  { id: 'cann00001', firstName: 'Ann', lastName: 'Tester0', email: 'ann@co-0.test', company: 'Co Zero', website: 'https://co-0.example', jobTitle: 'CEO' },
  { id: 'cbob00002', firstName: 'Bob', lastName: 'Tester1', email: 'bob@co-1.test', company: 'Co One', website: 'https://co-1.example', jobTitle: 'CTO' },
];
const pageStep = (page) => page.locator('button', { has: page.locator('span', { hasText: /^Page$/ }) }).first();
const dbRows = (page, table) => page.evaluate((t) => JSON.parse(JSON.stringify(window.__stubDb?.tables?.[t] || [])), table);
const editableIds = (page) => page.evaluate(async () => (await import('/src/lib/landingPages/templates.js')).TEMPLATES.filter((x) => x.editable).map((x) => x.id));

test.describe('Task 01: Video Outreach on Video Pages', () => {
  let tmp; let recording; let renderer;
  test.beforeAll(async ({ browser, baseURL }) => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-task01-'));
    recording = makeRecording(tmp);
    renderer = await startSiteRenderer();
    await warmUp(browser, baseURL, { recording, sitePage: renderer.page });
  });
  test.afterAll(async () => { await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  // `https: true` serves the studio from an https address: Video Pages refuses a video that is not https, as it should.
  const open = (browser, baseURL, extra = {}) => openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page, ...extra });
  const clean = (errors) => errors.filter((e) => !IGNORE.test(e));
  const consoleOf = (page) => { const out = []; page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/403|Failed to load resource|Puck: Skipped/.test(m.text())) out.push(m.text().slice(0, 300)); }); return out; };

  async function choose(page, id) {
    await pageStep(page).click();
    await page.locator('[data-outreach-choose-page]').click();
    const chooser = page.locator('[data-template-chooser]');
    await expect(chooser).toBeVisible({ timeout: 30_000 });
    await chooser.locator(`[data-template-card="${id}"]`).click();
    await chooser.locator('[data-template-confirm]').click();
    await expect(chooser).toHaveCount(0);
    await expect.poll(async () => (await savedDraft(page))?.page?.template, { timeout: 15_000 }).toBe(id);
  }
  async function editAndSave(page) {
    await page.locator('[data-outreach-edit-page]').click();
    const picker = page.locator('[data-landing-picker]');
    await expect(picker).toBeVisible({ timeout: 30_000 });
    await expect(picker).toHaveCount(1); // one window: no second editor
    await expect.poll(() => page.evaluate(() => document.querySelector('[data-landing-picker] [data-editor-host]')?.innerHTML.length || 0), { timeout: 60_000 }).toBeGreaterThan(1000);
    await page.waitForTimeout(1500);
    await picker.getByRole('button', { name: /Save page|Save and update/ }).click();
    await expect(picker).toHaveCount(0);
  }
  async function generate(page) {
    await page.getByRole('button', { name: /Generate & share/ }).first().click();
    await expect(page.getByRole('button', { name: 'Generate campaign' })).toBeEnabled({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Generate campaign' }).click();
    // the page is the last step of a run: its id is saved on the campaign only once the page is published
    await page.waitForFunction(() => { const d = JSON.parse(localStorage.getItem('outreach-draft-v1') || 'null'); return !!d?.campaign?.page?.id && /Campaign published/.test(document.body?.innerText || ''); }, null, { timeout: 4 * 60_000, polling: 500 });
  }

  // 01B: the Page step's chooser is the Video Pages template library, nothing else.
  test('01B: the Page step lists the Video Pages template library and a chosen design is kept on the campaign', async ({ browser, baseURL }) => {
    test.setTimeout(4 * 60_000);
    const { context, page, errors } = await open(browser, baseURL);
    try {
      await pageStep(page).click();
      await page.locator('[data-outreach-choose-page]').click();
      const chooser = page.locator('[data-template-chooser]');
      await expect(chooser).toBeVisible({ timeout: 30_000 });
      const lib = await editableIds(page);
      expect(lib.length).toBeGreaterThan(20);
      const shown = await chooser.locator('[data-template-card]').evaluateAll((n) => n.map((x) => x.getAttribute('data-template-card')));
      expect(shown.filter(Boolean).sort()).toEqual([...lib].sort()); // every design Video Pages offers, none added, none missing
      expect(shown.filter((x) => !x)).toHaveLength(1);               // plus the plain video page card
      log('library designs shown in Outreach:', lib.length);
      await chooser.locator(`[data-template-card="${lib[1]}"]`).click();
      await chooser.locator('[data-template-confirm]').click();
      await expect(chooser).toHaveCount(0);
      expect((await savedDraft(page)).page).toMatchObject({ template: lib[1], editor: null });
      await expect(page.locator('[data-outreach-edit-page]')).toBeVisible({ timeout: 15_000 });
      // choosing the plain video page again drops the landing page
      await page.locator('[data-outreach-choose-page]').click();
      await page.locator('[data-template-chooser] [data-template-card=""]').click();
      await page.locator('[data-template-chooser] [data-template-confirm]').click();
      await expect.poll(async () => (await savedDraft(page)).page, { timeout: 15_000 }).toBeNull();
      expect((await dbRows(page, 'landing_pages')).length).toBe(0); // choosing saves nothing in Video Pages
      expect(clean(errors)).toEqual([]);
    } finally { await context.close(); }
  });

  // 01C: Edit page is the one existing Video Pages editor; Save page returns the edit to the campaign.
  test('01C: Edit page opens the existing page editor once and Save page returns the edit to the campaign', async ({ browser, baseURL }) => {
    test.setTimeout(4 * 60_000);
    const { context, page, errors } = await open(browser, baseURL);
    const logged = consoleOf(page);
    try {
      const design = (await editableIds(page))[1];
      await choose(page, design);
      await editAndSave(page);
      const d = await savedDraft(page);
      const sections = await page.evaluate(async (id) => (await import('/src/lib/landingPages/templates.js')).TEMPLATES.find((x) => x.id === id).editorData.content.length, design);
      expect(d.page.template).toBe(design);
      expect(d.page.editor.content.length).toBe(sections); // the edited page came back into the campaign draft, section for section
      expect((await dbRows(page, 'landing_pages')).length).toBe(0); // nothing is saved in Video Pages until Generate
      expect(clean(errors)).toEqual([]); expect(logged).toEqual([]);
    } finally { await context.close(); }
  });

  // 01D + 01H + 01J: Generate publishes the chosen page with the campaign's personal player as its video; each contact's link keeps to
  // their own details; the page is not live before Generate is pressed.
  test('01D/01F/01H/01J: Generate puts the campaign video and each prospect\'s thumbnail on the chosen page and gives each prospect their own page link', async ({ browser, baseURL }) => {
    test.setTimeout(8 * 60_000);
    const { context, page, errors, backend } = await open(browser, baseURL, {
      https: true,
      // Ann's approved city and industry, and an offer the prospect advertises that nobody confirmed (the Research card writes these; here they are given directly)
      draftExtra: { research: { cann00001: { status: 'done', fetchedAt: new Date().toISOString(), overrides: { city: 'Tampa', industry: 'Plumbing' }, approved: { offer: 'Spring sale 50% off' } } } },
    });
    try {
      const design = (await editableIds(page))[1];
      await choose(page, design);
      expect((await dbRows(page, 'landing_pages')).length).toBe(0); // nothing is published before Generate is pressed
      await generate(page);
      const d = await savedDraft(page);
      const rows = await dbRows(page, 'landing_pages');
      expect(rows).toHaveLength(1);
      const row = rows[0];
      // 01D: the page's video is the campaign's personal player, not a fixed file
      expect(row.video_url).toBe(d.campaign.url);
      expect(row.video_url).toMatch(/^https:\/\/smartvid\.test\/watch\/[A-Za-z0-9_-]{8,32}$/);
      expect(row.source).toMatchObject({ kind: 'outreach', studio: 'outreach' });
      expect(row.config.template).toBe(design);
      expect(row.config.editor.content.length).toBeGreaterThan(0);
      // 01J: published only because Generate was pressed; every prospect record has its own link on that one page
      expect(row.published).toBe(true);
      expect(d.campaign.page.id).toBe(row.id);
      const links = d.campaign.links;
      expect(links).toHaveLength(2);
      for (const l of links) expect(new URL(l.pageLink).pathname).toBe(`/p/${row.id}`);
      expect(new Set(links.map((l) => l.pageLink)).size).toBe(2);
      // 01H: each link carries only that contact's details, and the approved research of Ann only (never the prospect's own, unconfirmed offer)
      const q = Object.fromEntries(links.map((l) => [l.contactId, new URL(l.pageLink).searchParams]));
      expect(q.cann00001.get('firstname')).toBe('Ann'); expect(q.cann00001.get('company')).toBe('Co Zero');
      expect(q.cann00001.get('city')).toBe('Tampa'); expect(q.cann00001.get('industry')).toBe('Plumbing'); expect(q.cann00001.has('offer')).toBe(false); expect(links[0].pageLink).not.toMatch(/Spring|sale/i);
      expect(q.cbob00002.get('firstname')).toBe('Bob'); expect(q.cbob00002.get('company')).toBe('Co One');
      expect(q.cbob00002.has('city')).toBe(false); expect(q.cbob00002.has('industry')).toBe(false);
      expect(links.find((l) => l.contactId === 'cbob00002').pageLink).not.toMatch(/Ann|Co%20Zero|Tampa|Plumbing/);
      // 01F: the thumbnails the designer makes come back as each prospect's picture, and as the cover of each prospect's own page link
      // (the page's one shared cover is set only from a still thumbnail; these are animated, so it stays empty, which is how the studio already behaved)
      const covers = links.map((l) => l.stillUrl || l.thumbnailUrl);
      expect(covers.every((u) => /^https:\/\/smartvid\.test\//.test(u || ''))).toBe(true);
      expect(links.map((l) => l.thumbnailUrl).filter(Boolean)).toHaveLength(2);
      const posters = Object.fromEntries((await dbRows(page, 'landing_page_contacts')).map((r) => [r.id, r.fields?.image]));
      for (const l of links) expect(posters[l.contactId]).toBe(l.stillUrl || l.thumbnailUrl);
      // 01J: nothing was sent anywhere: no mail, no message and no other site was contacted by publishing (every such request is blocked and recorded)
      expect(backend.stats.blocked.filter((x) => !IGNORE.test(x))).toEqual([]);
      expect(clean(errors)).toEqual([]);
    } finally { await context.close(); }
  });

  // 01I: close the studio and open it again: the page, video, thumbnails, variables and links are all still there.
  test('01I: closing and reopening the studio restores the page, video, contacts, thumbnails and links', async ({ browser, baseURL }) => {
    test.setTimeout(8 * 60_000);
    const { context, page, errors } = await open(browser, baseURL, { https: true });
    try {
      const design = (await editableIds(page))[1];
      await choose(page, design);
      await editAndSave(page);
      await generate(page);
      const d = await savedDraft(page);
      const snap = (x) => ({ page: x.page, video: x.video?.url, name: x.name, header: x.header, contacts: x.contacts.map((c) => [c.id, c.firstName, c.company]), pageRef: x.campaign.page, links: x.campaign.links.map((l) => [l.contactId, l.link, l.pageLink, l.thumbnailUrl || '']) });
      expect(d.campaign.links.every((l) => l.thumbnailUrl)).toBe(true); // thumbnails are part of what must survive
      const before = snap(d);
      // a fresh tab on the same browser profile: the studio opens from what it saved
      const again = await context.newPage();
      await again.goto(`${HTTPS_ORIGIN}/tests/e2e/outreach-scale/harness.html`);
      await again.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 });
      await page.close();
      expect(snap(await savedDraft(again))).toEqual(before);
      // and the studio shows it, not only the storage: the Page step offers Edit page on the same design, the Generate step the live page
      await pageStep(again).click();
      await expect(again.locator('[data-outreach-my-pages]')).toContainText('Your edited page', { timeout: 30_000 });
      await expect(again.locator('[data-outreach-edit-page]')).toBeVisible({ timeout: 15_000 });
      await again.getByRole('button', { name: /Generate & share/ }).first().click();
      await expect(again.locator('[data-outreach-landing]')).toContainText('Open the live page', { timeout: 30_000 });
      expect(await again.locator('[data-outreach-landing] a').first().getAttribute('href')).toBe(d.campaign.page.url);
      expect(clean(errors)).toEqual([]);
    } finally { await context.close(); }
  });
});
