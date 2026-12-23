// tests/e2e/smart-speech-extra-W3-modes.spec.js
//
// MODE rows: "Write a script" (8 kinds of script, create-for-me, call-to-action lines, write a sentence again, scene-aware shorten / expand),
// plus the "Translate and dub" and "Personalized in several languages" modes, which hand over to the Dub and Batch panels.
// Real Chromium; the free Piper voice speaks in the browser; the audio of what was added is heard by Whisper.
//   node scripts/speech-live/run-locked.mjs w3-mode npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-W3-modes.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, tickFeature, whisperFiles, makeTestVideo } from './smart-speech-helpers.js';
import { openEditor, uploadViaCard } from './tln-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3224';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-modes-align-audio/mode');
test.setTimeout(60 * 60 * 1000);

const FACTS = {
  business: 'Acme Dental', what: 'family dentistry', audience: 'busy parents', benefit: 'visits that fit around school hours',
  problem: 'long waits at the dentist', offer: 'a free whitening consultation', cta: 'Book your visit this week', site: 'acmedental.example', phone: '555 0100',
  steps: 'Pick a time online\nCome in for a check up\nLeave with a clear plan', topic: 'how a check up works', testimonial: 'They were kind and quick with my kids.', author: 'Maria',
};

async function fillFacts(modal, facts) {
  for (const [k, v] of Object.entries(facts)) {
    const el = modal.locator(`[data-write-fact="${k}"]`);
    await el.fill(v);
    await el.blur();
  }
}
const lines = (modal) => modal.locator('[data-seg] textarea').evaluateAll((els) => els.map((e) => e.value));

test('MODE write: eight script kinds, create for me, call-to-action lines, rewrite one sentence, scene-aware shorten and expand, then spoken', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[mode-write]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 600) ?? ''); };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  await ctx.addInitScript(() => {
    window.__audioBlobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { const u = orig(b); if (b && b.size > 2000 && (/audio|wav|octet/.test(b.type || '') || !b.type)) window.__audioBlobs.push({ blob: b, type: b.type, size: b.size }); return u; };
  });
  const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, note);
  await openEditor(page, 'Write mode');
  const source = makeTestVideo(OUT, 12);
  await uploadViaCard(page, source);
  const v1 = page.locator('.track-row', { hasText: /^\s*V1/ }).first();
  await page.getByText('source-video.mp4').first().dragTo(v1.locator('.track-row__clips').first(), { targetPosition: { x: 20, y: 20 } });
  await page.waitForTimeout(3000);

  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  const modes = await modal.locator('[data-mode]').evaluateAll((els) => els.map((e) => e.dataset.mode));
  note('modes in the Timeline Editor', modes);
  expect(modes).toContain('write');
  expect(modes, 'dub and multilingual are hidden where there is no Dub / Batch panel, not dead buttons').not.toEqual(expect.arrayContaining(['dub']));
  await modal.locator('[data-mode="write"]').click();
  await modal.locator('[data-write]').waitFor({ timeout: 10000 });
  await fillFacts(modal, FACTS);
  await page.screenshot({ path: path.join(OUT, 'mode-write-facts.png') });

  // each kind of script, written from the typed facts only
  const kinds = await modal.locator('[data-write-type] option').evaluateAll((os) => os.map((o) => o.value));
  expect(kinds).toEqual(['marketing', 'product', 'service', 'outreach', 'vsl', 'educational', 'testimonial', 'cta']);
  const written = {};
  for (const kind of kinds) {
    await modal.locator('[data-write-type]').selectOption(kind);
    await modal.locator('[data-act="write-make"]').click();
    await page.waitForTimeout(300);
    const t = await lines(modal);
    written[kind] = t;
    note(`script: ${kind}`, t);
    expect(t.length, `${kind} wrote lines`).toBeGreaterThan(1);
    const all = t.join(' ');
    // never an invented claim
    expect(all).not.toMatch(/\b(best|#1|number one|guarantee[d]?|award|cheapest|lowest price)\b/i);
    if (kind === 'service') expect(all).toContain('Acme Dental');
    if (kind === 'vsl' || kind === 'cta') expect(all).toContain('Book your visit this week');
    if (kind === 'testimonial') { expect(all.toLowerCase()).toContain('they were kind and quick with my kids'); expect(all).toContain('Maria'); }
    if (kind === 'product') expect(all.toLowerCase()).toContain('come in for a check up');
    if (kind === 'educational') expect(all.toLowerCase()).toContain('how a check up works');
    if (kind === 'outreach') {
      expect(all, 'outreach keeps the recipient tokens').toMatch(/\{\{firstName\}\}/);
      const fb = await modal.locator('[data-seg-fallback]').evaluateAll((els) => els.map((e) => e.value || e.textContent));
      note('outreach fallbacks', fb);
      expect(fb.some((x) => /Hi there|note for you|Thank you for watching/.test(x))).toBe(true);
    }
    await page.screenshot({ path: path.join(OUT, `mode-write-${kind}.png`) });
  }

  // "create a script for me" picks the kind from what was typed
  await modal.locator('[data-act="write-auto"]').click();
  await page.waitForTimeout(300);
  const auto = await lines(modal);
  note('create a script for me', { note: await modal.locator('[data-write-note]').innerText().catch(() => ''), auto });
  expect(auto.length).toBeGreaterThan(1);
  // call-to-action lines
  await modal.locator('[data-act="write-cta"]').click();
  await page.waitForTimeout(300);
  const cta = await lines(modal);
  note('call-to-action lines', cta);
  expect(cta.join(' ')).toContain('Book your visit this week');

  // one sentence written again: wording changes, the facts stay
  await modal.locator('[data-mode="write"]').click().catch(() => {});
  await modal.locator('[data-write-type]').selectOption('service');
  await modal.locator('[data-act="write-make"]').click();
  await page.waitForTimeout(300);
  const before = await lines(modal);
  const regen = modal.locator('[data-act="seg-regen"]').first();
  await regen.click();
  await page.waitForTimeout(400);
  const after = await lines(modal);
  note('one sentence written again', { before: before[0], after: after[0] });
  expect(after[0], 'the wording changed').not.toBe(before[0]);
  expect(after[0], 'the facts stay').toContain('Acme Dental');
  expect(after.slice(1), 'other lines were not touched').toEqual(before.slice(1));

  // scene-aware shorten / expand: type a wordy line, give the scene 11 s, and the filler words go while the facts stay
  const wc = (t) => t.trim().split(/\s+/).filter(Boolean).length;
  const first = modal.locator('[data-seg] textarea').first();
  const wordy = 'Welcome to Acme Dental, where we really are very happy to help families with simple and friendly dentistry. Book your visit this week and get a free whitening consultation.';
  await first.fill(wordy); await first.blur();
  await modal.locator('[data-write-scene]').fill('9'); await modal.locator('[data-write-scene]').blur();
  await page.waitForTimeout(300);
  const row = modal.locator('[data-fit-row]').first();
  await row.waitFor({ timeout: 10000 });
  const countBefore = (await row.locator('[data-fit-count]').innerText()).replace(/\s+/g, ' ');
  await row.locator('[data-act="write-shorten"]').click();
  await page.waitForTimeout(400);
  const shortText = (await lines(modal))[0];
  const shortNote = await modal.locator('[data-fit-note]').first().innerText().catch(() => '');
  note('after Shorten to the scene', { countBefore, wordsBefore: wc(wordy), wordsAfter: wc(shortText), note: shortNote, text: shortText });
  expect(wc(shortText), 'the line got shorter').toBeLessThan(wc(wordy));
  for (const k of ['Acme Dental', 'Book your visit this week']) expect(shortText, 'protected words stay: ' + k).toContain(k);
  await first.fill('Welcome to Acme Dental.'); await first.blur();
  await modal.locator('[data-write-scene]').fill('9'); await modal.locator('[data-write-scene]').blur();
  await page.waitForTimeout(300);
  await modal.locator('[data-fit-row]').first().locator('[data-act="write-expand"]').click();
  await page.waitForTimeout(400);
  const longText = (await lines(modal))[0];
  const expandNote = await modal.locator('[data-fit-note]').first().innerText().catch(() => '');
  note('after Expand to the scene', { wordsBefore: 4, wordsAfter: wc(longText), note: expandNote, text: longText });
  expect(wc(longText), 'the line got longer, from the typed facts only').toBeGreaterThan(4);
  expect(longText).toContain('Acme Dental');
  await page.screenshot({ path: path.join(OUT, 'mode-write-fit.png') });

  // approve, speak, add: Whisper hears the first line
  await modal.locator('[data-write-type]').selectOption('cta');
  await modal.locator('[data-act="write-make"]').click();
  await page.waitForTimeout(300);
  const spoken = (await lines(modal)).slice(0, 2);
  note('lines to speak', spoken);
  const b0 = await page.evaluate(() => window.__audioBlobs.length);
  const approve = modal.locator('[data-act="seg-approve-all"]');
  if (await approve.isVisible().catch(() => false)) await approve.click();
  await modal.locator('[data-act="add"]').click();
  for (const t0 = Date.now(); Date.now() - t0 < 12 * 60 * 1000;) {
    if (!(await modal.isVisible().catch(() => false))) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) { note('window said', errs); break; }
    await page.waitForTimeout(1500);
  }
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, 'mode-write-added.png') });
  const files = await page.evaluate(async (start) => Promise.all(window.__audioBlobs.slice(start).map(async ({ blob, type }) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return { type, b64: btoa(s) }; })), b0);
  const wavs = files.map((x, i) => { const f = path.join(OUT, `mode-write-audio-${i}.wav`); fs.writeFileSync(f, Buffer.from(x.b64, 'base64')); return f; });
  note('audio blobs', wavs.map((f) => path.basename(f)));
  expect(wavs.length, 'real speech was generated').toBeGreaterThan(0);
  const w = whisperFiles(OUT, 'mode-write', wavs.slice(0, 1).map((f, i) => ({ id: `w${i}`, file: f, text: spoken[0], lang: 'en' })));
  note('whisper', w);
  fs.writeFileSync(path.join(OUT, 'mode-write-results.json'), JSON.stringify({ written, auto, cta, regen: { before: before[0], after: after[0] }, shorten: { wordsBefore: wc(wordy), wordsAfter: wc(shortText), shortText, shortNote }, expand: { wordsAfter: wc(longText), longText, expandNote }, whisper: w }, null, 2));
  fs.writeFileSync(path.join(OUT, 'mode-write-run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid).toEqual([]);
  await ctx.close();
});

test('MODE hand-off: Translate and dub and Personalized in several languages open the real Dub and Batch panels', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[mode-handoff]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500) ?? ''); };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await tickFeature(root, 'spoken-variables');
  await tickFeature(root, 'batch-video-mp4');
  const open = async () => {
    if (!(await root.locator('[data-testid="fc-script"]').isVisible().catch(() => false))) await root.locator('[data-testid="free-content-toggle"]').click();
    const script = root.locator('[data-testid="fc-script"]');
    await script.waitFor({ timeout: 20000 });
    await script.fill('Hello and welcome.');
    await root.locator('[data-testid="fc-speak-script"]').click();
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    return modal;
  };
  let modal = await open();
  const modes = await modal.locator('[data-mode]').evaluateAll((els) => els.map((e) => e.dataset.mode));
  note('modes in the Personalize window', modes);
  expect(modes).toEqual(expect.arrayContaining(['write', 'dub', 'multilingual']));
  await page.screenshot({ path: path.join(OUT, 'mode-handoff-selector.png') });
  const dubToggle = root.locator('[data-testid="dub-local-toggle"]');
  const before = await dubToggle.getAttribute('aria-expanded').catch(() => null);
  note('dub panel expanded before', before);
  await modal.locator('[data-mode="dub"]').click();
  await modal.waitFor({ state: 'detached', timeout: 15000 });
  await expect(dubToggle).toHaveAttribute('aria-expanded', 'true', { timeout: 15000 });
  const dub = root.locator('[data-testid="dub-local-panel"]');
  await dub.waitFor({ timeout: 20000 });
  note('dub panel visible', await dub.isVisible());
  await page.screenshot({ path: path.join(OUT, 'mode-handoff-dub.png') });
  expect(await dub.isVisible()).toBe(true);
  modal = await open();
  await modal.locator('[data-mode="multilingual"]').click();
  await modal.waitFor({ state: 'detached', timeout: 15000 });
  const batch = root.locator('[data-testid="batchvid-panel"]');
  await batch.waitFor({ timeout: 20000 });
  note('batch panel visible', await batch.isVisible());
  await page.screenshot({ path: path.join(OUT, 'mode-handoff-batch.png') });
  expect(await batch.isVisible()).toBe(true);
  fs.writeFileSync(path.join(OUT, 'mode-handoff-run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid).toEqual([]);
  await ctx.close();
});
