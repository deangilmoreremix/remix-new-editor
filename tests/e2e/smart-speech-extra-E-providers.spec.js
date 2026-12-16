// tests/e2e/smart-speech-extra-E-providers.spec.js
//
// Provider switching in the REAL Smart Speech window (opened from the Personalization Modal): piper -> head -> multi -> local, one
// window, one short line. For every switch: which worker / model files the browser actually used (observed on the page and the
// network, not read from the code), real audio out (ffprobe + level), Whisper hears the line. Nothing mocked.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, volume, whisperFiles } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/real-app-extra/E-providers');
const LINE = 'Hi Sarah, welcome to Acme Dental.';
const ORDER = (process.env.SS_PROVIDERS || 'piper,head,multi,local').split(',');
// This sandbox shares memory with other jobs and OOM-kills a page that loads every engine; SS_PROVIDERS runs the switching in parts.
const TAG = ORDER.join('-');
// Evidence that a given engine ran: a worker script or a model file request that only that engine uses.
const ENGINE = { piper: /piper/i, head: /headtts|head-tts|kokoro|style_tts|onnx-community\/Kokoro/i, multi: /supertonic|supertone/i, local: /kokoro|local-voice|\.onnx/i };
test.setTimeout(60 * 60 * 1000);

test('E: switching provider changes the engine actually used and each makes real audio', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  await withBrowserLock('agent-C-K', async () => {
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[E]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const ctx = await newAppContext(browser);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  watchPage(page, note);
  let bucket = null; const seenBy = {};
  const record = (kind, url) => { if (!bucket) return; (seenBy[bucket] ??= new Set()).add(`${kind} ${url.slice(0, 160)}`); };
  page.on('worker', (w) => record('worker', w.url()));
  page.on('request', (r) => { if (/huggingface|hf\.co|\.onnx|\.wasm|\.json|\/models\//.test(r.url()) && !/127\.0\.0\.1:\d+\/(src|node_modules)\/(?!.*\.worker)/.test(r.url())) record('request', r.url()); });
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  const items = []; const results = [];
  for (const prov of ORDER) {
    bucket = prov;
    const btn = modal.locator(`[data-provider="${prov}"]`);
    if (!(await btn.count())) { note('provider not offered', prov); continue; }
    await btn.click();
    await expect(btn).toHaveAttribute('aria-checked', 'true');
    await modal.locator('[data-k="text"]').fill(LINE);
    await modal.locator('audio.speech-modal__audio').evaluate((el) => { el.removeAttribute('src'); el.hidden = true; }).catch(() => {});
    const t0 = Date.now();
    await modal.locator('[data-act="preview"]').click();
    for (;;) {
      if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) { await page.screenshot({ path: path.join(OUT, `${prov}-error.png`) }); throw new Error(`${prov}: Smart Speech reported: ${errs.join(' | ')}`); }
      if (Date.now() - t0 > Number(process.env.SS_GEN_MIN || 15) * 60 * 1000) throw new Error(`${prov}: generation did not finish in 15 min`);
      await page.waitForTimeout(1500);
    }
    const seconds = (Date.now() - t0) / 1000;
    const file = path.join(OUT, `${prov}.wav`);
    const b64 = await modal.locator('audio.speech-modal__audio').evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    const p = probeFile(file); const vol = volume(file);
    await page.screenshot({ path: path.join(OUT, `${prov}.png`) });
    note('generated', { prov, seconds, duration: p.duration, ...vol, evidence: [...(seenBy[prov] ?? [])].slice(0, 12) });
    expect(p.duration, `${prov} duration`).toBeGreaterThan(1);
    expect(vol.mean, `${prov} audible`).toBeGreaterThan(-50);
    items.push({ id: prov, file, text: LINE }); results.push({ prov, seconds, duration: p.duration, ...vol, evidence: [...(seenBy[prov] ?? [])] });
  }
  const heard = whisperFiles(OUT, `e-${TAG}`, items);
  results.forEach((r) => { const h = heard.find((x) => x.id === r.prov); r.heard = h.heard; r.similarity = h.similarity; });
  note('whisper', heard.map((h) => `${h.id}: ${h.heard}`));
  for (const r of results) {
    expect(r.similarity, `${r.prov} Whisper agreement: ${r.heard}`).toBeGreaterThan(0.7);
    expect(r.evidence.some((e) => ENGINE[r.prov].test(e)), `${r.prov}: the engine's own worker/model was used. Seen: ${r.evidence.join(' ; ')}`).toBe(true);
  }
  // switching changed the engine: a worker or model file unique to each provider appeared in its own window of time
  for (const a of results) for (const b of results) if (a.prov !== b.prov) {
    const onlyA = a.evidence.filter((e) => ENGINE[a.prov].test(e) && !b.evidence.includes(e));
    expect(onlyA.length, `${a.prov} used something ${b.prov} did not`).toBeGreaterThan(0);
  }
  fs.writeFileSync(path.join(OUT, `results-${TAG}.json`), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(OUT, `network-hosts-${TAG}.json`), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, `run-log-${TAG}.json`), JSON.stringify(log, null, 2));
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  await ctx.close();
  });
});
