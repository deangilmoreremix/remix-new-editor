/* global document, window */
// Task 01 (steps 01B to 01J): the Video Outreach studio on the existing Video Pages pieces, in a real browser.
// Stand-in backend, nothing paid, nothing leaves localhost. Each test names the step it proves.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, savedDraft, log, warmUp } from './studio.js';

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
});
