// tests/e2e/smart-speech-extra-L-library-filters.spec.js
//
// The parts of the voice library and the engine panel that need no model download, driven in the REAL Smart Speech window: automatic engine
// choice ("Pick an engine for me"), the library filters (language, accent, local or worker, download state, style), the Recommended tab,
// favorites and the default voice per language and per project surviving a page reload (localStorage), the notice shown when a default is applied.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchPage, openPersonalizationModal, goToStep3 } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/provider-registry-voice-library/library-filters');
test.setTimeout(20 * 60 * 1000);

test('L: auto engine choice, library filters, recommended, favorites and defaults persisting', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[L]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const ctx = await newAppContext(browser);
  const page = await ctx.newPage();
  watchPage(page, note);
  const openWindow = async () => {
    const root = await openPersonalizationModal(page, APP, note);
    await goToStep3(page, root);
    await root.locator('[data-testid="free-content-toggle"]').click();
    await root.locator('[data-testid="fc-script"]').fill('Hello there.');
    await root.locator('[data-testid="fc-speak-script"]').click();
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    return modal;
  };
  const provider = (modal) => modal.locator('[data-provider][aria-checked="true"]').getAttribute('data-provider');
  const rowKeys = (lib) => lib.locator('[data-vl-row]').evaluateAll((r) => r.map((x) => x.getAttribute('data-vl-row')));
  const openAuto = async (m) => { if (!(await m.locator('[data-auto-needs]').isVisible())) await m.locator('[data-autopick] summary').click(); };
  const results = {};
  let modal = await openWindow();

  // 1. automatic engine choice
  await modal.locator('[data-autopick] summary').click();
  await openAuto(modal);
  await modal.locator('[data-act="auto-pick"]').click();
  const plain = { provider: await provider(modal), message: await modal.locator('[data-auto-msg]').innerText() };
  note('Pick an engine for me (English, no special need)', plain);
  if (!(await modal.locator('[data-auto-needs]').isVisible())) await modal.locator('[data-autopick] summary').click();
  await modal.locator('[data-auto-needs]').check();
  if (!(await modal.locator('[data-act="auto-pick"]').isVisible())) await modal.locator('[data-autopick] summary').click();
  await openAuto(modal);
  await modal.locator('[data-act="auto-pick"]').click();
  const timed = { provider: await provider(modal), message: await modal.locator('[data-auto-msg]').innerText() };
  note('Pick an engine for me (needs the voice itself to time each word)', timed);
  expect(timed.provider, 'only the HeadTTS engine measures word timing itself').toBe('head');
  await openAuto(modal);
  await modal.locator('[data-auto-needs]').uncheck();
  await modal.locator('[data-provider="multi"]').click();
  await modal.locator('[data-k="language"]').selectOption('es');
  await openAuto(modal);
  await modal.locator('[data-act="auto-pick"]').click();
  const spanish = { provider: await provider(modal), message: await modal.locator('[data-auto-msg]').innerText() };
  note('Pick an engine for me (Spanish)', spanish);
  expect(['piper', 'multi']).toContain(spanish.provider);
  results.autoPick = { plain, timed, spanish };

  // 2. library filters
  await modal.locator('[data-act="open-voices"]').click();
  const lib = modal.locator('[data-vlib]');
  await lib.waitFor();
  await lib.locator('[data-vl-f="language"]').selectOption('es');
  const es = await rowKeys(lib);
  expect(es.length).toBeGreaterThan(5);
  expect(es.every((k) => /^(piper|multi|sherpa|chatterbox|qwen3):/.test(k)), `Spanish rows are Spanish-capable engines: ${es}`).toBe(true);
  const accentOpts = await lib.locator('[data-vl-f="accent"] option').evaluateAll((os) => os.map((o) => ({ value: o.value, text: o.textContent })));
  note('accents offered for Spanish', accentOpts);
  const mx = accentOpts.find((o) => /mexic/i.test(o.text));
  expect(mx, 'a Mexican accent is offered').toBeTruthy();
  await lib.locator('[data-vl-f="accent"]').selectOption(mx.value);
  const mxRows = await rowKeys(lib);
  note('Mexican Spanish rows', mxRows);
  expect(mxRows.length).toBeGreaterThan(0);
  expect(mxRows.every((k) => /es_MX/.test(k))).toBe(true);
  await lib.locator('[data-vl-f="accent"]').selectOption('');
  await lib.locator('[data-vl-f="language"]').selectOption('');
  await lib.locator('[data-vl-f="execution"]').selectOption('local');
  const local = await rowKeys(lib);
  expect(local.every((k) => !/^(chatterbox|qwen3|minimax|openai):/.test(k)), 'the local filter shows no worker or cloud voice').toBe(true);
  const execOpts = await lib.locator('[data-vl-f="execution"] option').evaluateAll((os) => os.map((o) => o.value));
  note('where it runs options', execOpts);
  await lib.locator('[data-vl-f="execution"]').selectOption('');
  const dlOpts = await lib.locator('[data-vl-f="download"] option').evaluateAll((os) => os.map((o) => ({ value: o.value, text: o.textContent })));
  note('download state options', dlOpts);
  const nd = dlOpts.find((o) => /not/i.test(o.text) && o.value);
  if (nd) { await lib.locator('[data-vl-f="download"]').selectOption(nd.value); const n = await lib.locator('[data-vl-row]').count(); note('not-downloaded rows', n); expect(n).toBeGreaterThan(0); expect(await lib.locator('[data-vl-state="downloaded"]').count()).toBe(0); await lib.locator('[data-vl-f="download"]').selectOption(''); }
  const styleOpts = await lib.locator('[data-vl-f="style"] option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  note('styles offered (only what an engine can produce)', styleOpts);
  results.filters = { spanishRows: es.length, mexicanRows: mxRows, executionOptions: execOpts, downloadOptions: dlOpts, styles: styleOpts };
  await page.screenshot({ path: path.join(OUT, 'library-filters.png') });

  // 3. recommended
  await lib.locator('[data-vl-tab="recommended"]').click();
  await lib.locator('[data-vl="usecase"]').selectOption('sync');
  const rec = await rowKeys(lib);
  note('recommended for exact word timing', rec);
  expect(rec.length).toBeGreaterThan(0);
  expect(rec.every((k) => k.startsWith('head:')), 'only HeadTTS voices measure word timing themselves').toBe(true);
  results.recommended = rec.slice(0, 5);

  // 4. favorites and defaults, then a page reload
  await lib.locator('[data-vl-tab="all"]').click();
  await lib.locator('[data-vl-f="provider"]').selectOption('piper');
  await lib.locator('[data-vl-f="language"]').selectOption('es');
  const target = (await rowKeys(lib))[0];
  const row = lib.locator(`[data-vl-row="${target}"]`);
  await row.locator('[data-vl-act="fav"]').click();
  await row.locator('[data-vl-act="use"]').click();
  await page.waitForTimeout(500);
  await modal.locator('[data-act="open-voices"]').click();
  await lib.locator('[data-vl-act="def-lang"]').click();
  await lib.locator('[data-vl-act="def-project"]').click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('remix.smartSpeech.library.v1') || '{}'));
  note('stored', stored);
  expect(stored.favorites).toContain(target);
  expect(Object.values(stored.defaults.language)).toContain(target);
  expect(Object.values(stored.defaults.project)).toContain(target);
  results.stored = stored;
  await page.reload({ waitUntil: 'domcontentloaded' });
  modal = await openWindow();
  const notice = await modal.locator('[data-notice]').innerText().catch(() => '');
  note('window after reload', { notice, provider: await provider(modal) });
  await modal.locator('[data-act="open-voices"]').click();
  await lib.locator('[data-vl-tab="favorites"]').click();
  expect(await rowKeys(lib)).toContain(target);
  results.afterReload = { notice, favorites: await rowKeys(lib) };
  await page.screenshot({ path: path.join(OUT, 'favorites-after-reload.png') });
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  await ctx.close();
});
