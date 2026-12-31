// tests/e2e/smart-speech-extra-Z2-qa-failing-cases.spec.js
//
// QA-002 (recipient name spoken), QA-004 (product spoken), QA-007 (CTA spoken): the failing cases in the REAL Timeline Editor, nothing mocked.
// (The guided Personalization Modal has no recipient-name field, so the Timeline route is used.) One real Smart Speech line (Piper) is added
// to a real uploaded video; the contacts the preview can show are saved in the app's own contact store, and each one is selected in turn:
//   good      Sarah / Acme Dental / product Whitening / CTA "Schedule your appointment today"  -> nothing about those four is reported
//   wrongName Marcus (the line greets Sarah)                                                    -> a warning that names the recipient
//   product   product "Root canal" (the line sells Whitening)                                    -> a warning that names the product
//   cta       CTA "Book a free consultation" (the line says "Schedule your appointment today")   -> a warning that names the call to action
// The quality dialog (timeline-qa) is read after each switch: row ids, statuses and texts go to results.json, with a screenshot per case.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, makeTestVideo, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/gap2/qa-failing');
const LINE = 'Hi Sarah, welcome to Acme Dental. Whitening is our specialty. Schedule your appointment today.';
test.setTimeout(60 * 60 * 1000);

const rows = (loc) => loc.evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid').replace(/^tqa-(pass-)?/, ''), status: e.getAttribute('data-status') || (/^tqa-pass-/.test(e.getAttribute('data-testid')) ? 'pass' : null), text: (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300) })));

const CONTACTS = {
  good: { id: 'qa-good', first: 'Sarah', business: 'Acme Dental', product: 'Whitening', cta: 'Schedule your appointment today' },
  wrongName: { id: 'qa-name', first: 'Marcus', business: 'Acme Dental', product: 'Whitening', cta: 'Schedule your appointment today' },
  product: { id: 'qa-prod', first: 'Sarah', business: 'Acme Dental', product: 'Root canal', cta: 'Schedule your appointment today' },
  cta: { id: 'qa-cta', first: 'Sarah', business: 'Acme Dental', product: 'Whitening', cta: 'Book a free consultation' },
};

test('QA-002/004/007: wrong name, wrong product and missing CTA are flagged by name; a correct project is not', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[Z2]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const source = makeTestVideo(OUT);
  await withBrowserLock('gap2-qa', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
    await disableTours(ctx); await warmDevServer(ctx, APP);
    const net = watchNetwork(ctx);
    const page = await ctx.newPage();
    page.on('dialog', (d) => { note('dialog', d.message().slice(0, 160)); d.accept().catch(() => {}); });
    page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
    await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
    const skip = page.getByRole('button', { name: 'Skip for now' });
    await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('div.fixed.inset-0').forEach((e) => { if (/API keys/.test(e.innerText)) e.remove(); })).catch(() => {});
    const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
    const newProject = page.getByRole('button', { name: 'New Project', exact: true });
    await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
    if (!(await editTab.isVisible().catch(() => false))) {
      await newProject.click();
      const nameBox = page.getByRole('textbox').first();
      if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('QA failing cases');
      const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
      if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
    }
    await editTab.click({ timeout: 120000 });
    await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
    const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
    await page.getByText('Add your video', { exact: true }).first().click();
    await (await chooser).setFiles(source);
    await page.waitForTimeout(6000);
    const asset = page.getByText('source-video.mp4', { exact: false }).first();
    const lb = await page.getByText('V1', { exact: true }).first().boundingBox(); const ab = await asset.boundingBox();
    if (!lb || !ab) throw new Error('could not find the media pool item or the V1 track');
    await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
    await page.mouse.move(lb.x + 160, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
    await page.waitForTimeout(3000);

    // contacts, saved in the app's own store (what the Personalize window writes)
    await page.evaluate(async (list) => {
      const store = await import('/src/lib/contactStore.js');
      for (const c of list) {
        store.saveContact({ id: c.id, name: c.first, firstName: c.first, email: `${c.id}@example.test`, company: c.business });
        store.saveProfile({ id: c.id, contact: { name: c.first, firstName: c.first, company: c.business }, personalization: { business: { businessName: c.business, productName: c.product, callToAction: c.cta } } });
      }
      store.selectContact(list[0].id);
    }, Object.values(CONTACTS));

    // one real spoken line
    await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
    const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    await modal.locator('[data-k="text"]').fill(LINE);
    await modal.locator('[data-act="preview"]').click();
    await expect.poll(() => modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false), { timeout: 15 * 60000, intervals: [2000] }).toBe(true);
    await modal.locator('[data-act="add"]').click();
    await modal.waitFor({ state: 'detached', timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(2500);
    if (!(await page.locator('[data-testid="timeline-qa"]').isVisible().catch(() => false))) await page.locator('[data-testid="timeline-qa-open"]').click({ timeout: 30000 });
    const dlg = page.locator('[data-testid="timeline-qa"]'); await dlg.waitFor({ timeout: 30000 });

    const results = {};
    for (const [name, c] of Object.entries(CONTACTS)) {
      await page.evaluate(async (id) => { const store = await import('/src/lib/contactStore.js'); store.selectContact(id); }, c.id);
      await page.waitForTimeout(1500);
      await dlg.locator('[data-testid="timeline-qa-recheck"]').click();
      await page.waitForTimeout(2500);
      const all = await rows(dlg.locator('li[data-testid^="tqa-"]'));
      const mine = all.filter((r) => /recipient|say-|personalizedContent/.test(r.id));
      results[name] = { contact: c, summary: await dlg.locator('[data-testid="timeline-qa-summary"]').innerText(), relevant: mine, all };
      note(name, mine);
      await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    }
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ line: LINE, results }, null, 2));

    const pc = (n) => results[n].relevant.find((r) => r.id === 'personalizedContent');
    // correct project: none of the four details is reported
    expect(pc('good')?.status, 'good project: personalized content passes').toBe('pass');
    expect(results.good.relevant.filter((r) => ['fail', 'warn'].includes(r.status)), 'good project: nothing failing or warning about name/product/CTA').toEqual([]);
    // QA-002
    expect(pc('wrongName')?.status).toBe('warn');
    expect(pc('wrongName')?.text).toContain('Marcus');
    // QA-004
    expect(pc('product')?.status).toBe('warn');
    expect(pc('product')?.text).toContain('Root canal');
    // QA-007
    expect(pc('cta')?.status).toBe('warn');
    expect(pc('cta')?.text).toContain('Book a free consultation');
    fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
    expectNoPaid(net);
    fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
    await ctx.close();
  });
});
