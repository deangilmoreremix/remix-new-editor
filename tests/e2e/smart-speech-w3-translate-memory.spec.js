// tests/e2e/smart-speech-w3-translate-memory.spec.js
//
// Translation model choice on a low-memory device, through the REAL Smart Speech window (Personalization Modal > Generate free content > Speak this):
// the browser's own memory report (navigator.deviceMemory, the value the app reads) is set before the page loads, then Translate > Arabic is pressed.
//   A the device reports 8 GB: the free translator offered is the large M2M100 (ranked first for Arabic);
//   B the device reports 2 GB: the large model is left out and the SMALL OPUS-MT pair is offered instead (low-memory alternative), with its size;
//   C the device reports 0.25 GB: no free translator fits and the window says so, naming the memory (memory warning); nothing is downloaded.
// The download question is declined in A and B, so no model is fetched; what is read is the real question and status the person sees.
//   node scripts/speech-live/run-locked.mjs w3qa npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-w3-translate-memory.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, openPersonalizationModal, goToStep3, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-qa-batch-tests/translate-memory');
test.setTimeout(30 * 60 * 1000);
test.describe.configure({ mode: 'serial' });
const LINE = 'Hi Sarah, welcome to Acme Dental. Book your appointment today.';

async function run(browser, tag, gb) {
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript((g) => { try { Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => g, configurable: true }); } catch { /* keep */ } }, gb);
  await disableTours(ctx); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const modelHosts = new Set(); ctx.on('request', (r) => { if (/huggingface\.co|hf\.co/.test(r.url()) && /m2m|opus|marian|nllb/i.test(r.url()) && !/birefnet/i.test(r.url())) modelHosts.add(r.url().slice(0, 120)); });
  const page = await ctx.newPage();
  const asked = []; page.on('dialog', (d) => { asked.push(d.message()); d.dismiss().catch(() => {}); });
  const root = await openPersonalizationModal(page, APP, console.log);
  await goToStep3(page, root);
  const seen = await page.evaluate(() => navigator.deviceMemory);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE); await modal.locator('[data-k="text"]').dispatchEvent('input');
  await modal.locator('[data-k="xlang"]').selectOption('ar');
  await modal.locator('[data-act="translate"]').click();
  // wait for the question (a dialog) or the window's own error
  let status = '', errors = [];
  for (let i = 0; i < 90; i++) {
    await page.waitForTimeout(1000);
    status = (await modal.locator('.speech-modal__trstatus').innerText().catch(() => '')).replace(/\s+/g, ' ');
    errors = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (asked.length || errors.length) break;
  }
  await page.waitForTimeout(1500);
  errors = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => errors);
  await page.screenshot({ path: path.join(OUT, `${tag}.png`) });
  const r = { tag, deviceMemoryReportedToPage: seen, question: asked, status, errors, modelRequests: [...modelHosts] };
  fs.writeFileSync(path.join(OUT, `${tag}.json`), JSON.stringify({ ...r, hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  console.log('[TM]', JSON.stringify(r));
  expectNoPaid(net);
  await ctx.close();
  return r;
}

test('A: 8 GB device is offered the large M2M100 for Arabic', async ({ browser }) => {
  const r = await run(browser, 'A-8GB', 8);
  expect(r.deviceMemoryReportedToPage).toBe(8);
  expect(r.question.join(' ') + ' ' + r.status).toMatch(/M2M100/i);
});
test('B: 2 GB device is offered the small OPUS-MT pair, never M2M100', async ({ browser }) => {
  const r = await run(browser, 'B-2GB', 2);
  expect(r.deviceMemoryReportedToPage).toBe(2);
  expect(r.question.join(' ') + ' ' + r.status).toMatch(/OPUS-MT/i);
  expect(r.question.join(' ') + ' ' + r.status).not.toMatch(/M2M100/i);
  expect(r.modelRequests, 'declined: no model downloaded').toEqual([]);
});
test('C: 0.25 GB device: the window says no free translator fits this device\'s memory', async ({ browser }) => {
  const r = await run(browser, 'C-quarter-GB', 0.25);
  expect(r.errors.join(' ')).toMatch(/more memory/i);
  expect(r.question, 'nothing was offered for download').toEqual([]);
  expect(r.modelRequests).toEqual([]);
});
