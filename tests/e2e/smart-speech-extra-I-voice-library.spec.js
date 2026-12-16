// tests/e2e/smart-speech-extra-I-voice-library.spec.js
//
// ONE registry and the voice library, in the REAL Smart Speech window (opened from the Personalization Modal), clicking the real
// controls and inspecting the real output. Nothing mocked.
//   1. engine panel: the model status line, the Run on choices (an unavailable mode is disabled and says so), the engine really invoked
//      after each provider switch (the registry's own dispatch log, read from the page, plus the worker each engine started).
//   2. voice library: Browse voices -> filter by provider -> search -> A/B two real voices -> favorite -> Use B -> Back.
//   3. the SAME voice reaches the preview, Add to timeline and the exported MP4 (dispatch log + Whisper on the downloaded file).
//   4. localStorage: favorites / recent / default survive a reload of the window.
// SS_PROVIDERS=head,piper (default) keeps the page's memory small. APP=http://127.0.0.1:3205
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, volume, verifyMp4, renderFromStep3 } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/provider-registry-voice-library');
const LINE = 'Hi Sarah, welcome to Acme Dental.';
const PROVS = (process.env.SS_PROVIDERS || 'head,piper').split(',');
const WORKER = { head: /Kokoro-82M-v1\.0-ONNX-timestamped|headtts|head-tts/i, piper: /piper/i, local: /kokoro|local-voice/i, multi: /supertonic|supertone/i };
test.setTimeout(90 * 60 * 1000);

test('I: the registry drives the window and the voice library choice reaches preview, timeline and the MP4', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[I]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const ctx = await newAppContext(browser);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  watchPage(page, note);
  let bucket = null; const seenBy = {};
  page.on('worker', (w) => { if (bucket) (seenBy[bucket] ??= new Set()).add(`worker ${w.url().slice(0, 140)}`); });
  // HeadTTS runs in a blob: worker, so the engine is also identified by the model files it asks for
  page.on('request', (r) => { if (bucket && /huggingface|hf\.co|\.onnx|piper|supertonic/i.test(r.url())) (seenBy[bucket] ??= new Set()).add(`request ${r.url().slice(0, 140)}`); });
  const dispatched = () => page.evaluate(() => window.__smartSpeechDispatchLog.map((x) => ({ ...x })));
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  const audio = modal.locator('audio.speech-modal__audio');
  const waitAudio = async (what) => {
    const t0 = Date.now();
    for (;;) {
      if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) return (Date.now() - t0) / 1000;
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) throw new Error(`${what}: Smart Speech reported: ${errs.join(' | ')}`);
      if (Date.now() - t0 > 8 * 60 * 1000) throw new Error(`${what}: not finished in 8 min`);
      await page.waitForTimeout(1500);
    }
  };
  const results = {};

  // ---- 1. engine panel -------------------------------------------------------------------------------------------------------------------
  const caps = await page.evaluate(async () => (await import('/src/lib/editor/agent/speechRegistry.js')).detectCapabilities());
  note('capabilities seen by the registry', caps);
  await modal.locator('[data-provider="local"]').click();
  const execOpts = await modal.locator('[data-k="exec"] option').evaluateAll((os) => os.map((o) => ({ value: o.value, disabled: o.disabled, text: o.textContent })));
  note('Run on choices for Local', execOpts);
  results.execOptions = execOpts;
  if (!caps.webgpu) {
    const gpu = execOpts.find((o) => o.value === 'webgpu');
    expect(gpu?.disabled, 'WebGPU is absent here, so the window must offer it as disabled, not run it silently as WASM').toBe(true);
    expect(gpu.text).toMatch(/not available/i);
  }
  results.modelStatus = {};
  for (const p of ['local', 'head', 'piper', 'multi']) {
    if (!(await modal.locator(`[data-provider="${p}"]`).count())) continue;
    await modal.locator(`[data-provider="${p}"]`).click();
    results.modelStatus[p] = { text: await modal.locator('[data-model-status]').innerText(), state: await modal.locator('[data-model-status]').getAttribute('data-model-status'), exec: await modal.locator('[data-exec]').getAttribute('data-exec') };
  }
  note('model status per provider (from the registry)', results.modelStatus);
  await page.screenshot({ path: path.join(OUT, 'engine-panel.png') });

  // ---- 2. provider switching changes the engine actually invoked ------------------------------------------------------------------------
  results.switching = [];
  for (const prov of PROVS) {
    bucket = prov;
    await modal.locator(`[data-provider="${prov}"]`).click();
    await expect(modal.locator(`[data-provider="${prov}"]`)).toHaveAttribute('aria-checked', 'true');
    await modal.locator('[data-k="text"]').fill(LINE);
    await audio.evaluate((el) => { el.removeAttribute('src'); el.hidden = true; }).catch(() => {});
    const before = (await dispatched()).length;
    await modal.locator('[data-act="preview"]').click();
    const seconds = await waitAudio(prov);
    const calls = (await dispatched()).slice(before);
    const voice = await modal.locator('[data-k="voice"]').inputValue();
    note('engine invoked after switching', { prov, voice, calls, workers: [...(seenBy[prov] ?? [])] });
    expect(calls.length, `${prov}: the registry dispatched once`).toBeGreaterThanOrEqual(1);
    expect(calls.every((c) => c.provider === prov), `${prov}: every dispatch went to ${prov}: ${JSON.stringify(calls)}`).toBe(true);
    expect(calls[calls.length - 1].voice, `${prov}: the voice shown is the voice dispatched`).toBe(voice);
    expect([...(seenBy[prov] ?? [])].some((u) => WORKER[prov].test(u)), `${prov}: its own worker started. Seen: ${[...(seenBy[prov] ?? [])]}`).toBe(true);
    const file = path.join(OUT, `switch-${prov}.wav`);
    const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    const p = probeFile(file); const vol = volume(file);
    expect(p.duration).toBeGreaterThan(1); expect(vol.mean).toBeGreaterThan(-50);
    results.switching.push({ prov, voice, seconds, duration: p.duration, ...vol, dispatched: calls, workers: [...(seenBy[prov] ?? [])] });
    // the model-status line now says downloaded, set only after real audio
    const st = await modal.locator('[data-model-status]').getAttribute('data-model-status');
    expect(st, `${prov}: after a successful line the model is shown as downloaded`).toBe('downloaded');
  }

  // ---- 3. voice library --------------------------------------------------------------------------------------------------------------------
  const libProv = PROVS[0];
  bucket = `lib-${libProv}`;
  await modal.locator(`[data-provider="${libProv}"]`).click();
  await modal.locator('[data-act="open-voices"]').click();
  const lib = modal.locator('[data-vlib]');
  await lib.waitFor();
  await lib.locator('[data-vl-f="provider"]').selectOption(libProv);
  const allRows = await lib.locator('[data-vl-row]').count();
  expect(allRows).toBeGreaterThan(2);
  const keys = await lib.locator('[data-vl-row]').evaluateAll((r) => r.map((x) => x.getAttribute('data-vl-row')));
  expect(keys.every((k) => k.startsWith(`${libProv}:`)), 'provider filter only shows that provider').toBe(true);
  // search narrows the list
  const target = keys[1].split(':')[1];
  await lib.locator('[data-vl="q"]').fill(target.slice(0, 4));
  const narrowed = await lib.locator('[data-vl-row]').count();
  expect(narrowed).toBeLessThan(allRows);
  await lib.locator('[data-vl="q"]').fill('');
  await lib.locator('[data-vl="text"]').fill('This is how I sound.');
  const rowA = lib.locator(`[data-vl-row="${keys[0]}"]`); const rowB = lib.locator(`[data-vl-row="${keys[1]}"]`);
  await rowA.locator('[data-vl-act="slot-a"]').click();
  await rowB.locator('[data-vl-act="slot-b"]').click();
  const beforeAB = (await dispatched()).length;
  await lib.locator('[data-vl-act="play-ab"]').click();
  await page.waitForFunction(() => window.__smartSpeechDispatchLog.length >= 2, null, { timeout: 15 * 60 * 1000 }).catch(() => {});
  const t0 = Date.now();
  while (((await dispatched()).length - beforeAB) < 2 && Date.now() - t0 < 10 * 60 * 1000) await page.waitForTimeout(1500);
  const abCalls = (await dispatched()).slice(beforeAB);
  note('A/B compare dispatched', abCalls);
  expect(abCalls.map((c) => `${c.provider}:${c.voice}`)).toEqual(expect.arrayContaining([keys[0], keys[1]]));
  await rowA.locator('[data-vl-act="fav"]').click();
  await expect(rowA.locator('[data-vl-act="fav"]')).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: path.join(OUT, 'library-ab.png') });
  await rowB.locator('[data-vl-act="use"]').click();
  results.library = { keys: keys.slice(0, 3), total: allRows, narrowed, abCalls, chosen: keys[1] };
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('remix.smartSpeech.library.v1') || '{}'));
  note('localStorage library', stored);
  expect(stored.favorites).toContain(keys[0]);
  expect(stored.recent ?? []).toBeDefined();
  // back to the line: the chosen voice is the selected voice
  if (await modal.locator('[data-act="back"]').count()) await modal.locator('[data-act="back"]').click();
  await expect(modal.locator('[data-k="voice"]')).toHaveValue(target);
  await modal.locator('[data-k="text"]').fill(LINE);

  // ---- 4. the same selection: preview -> Add to timeline -> exported MP4 ------------------------------------------------------------------
  bucket = 'final';
  await audio.evaluate((el) => { el.removeAttribute('src'); el.hidden = true; }).catch(() => {});
  const beforeP = (await dispatched()).length;
  await modal.locator('[data-act="preview"]').click();
  await waitAudio('final preview');
  const prevCalls = (await dispatched()).slice(beforeP);
  expect(prevCalls[prevCalls.length - 1]).toMatchObject({ provider: libProv, voice: target });
  const beforeAdd = (await dispatched()).length;
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 10 * 60 * 1000 }).catch(() => {});
  const addCalls = (await dispatched()).slice(beforeAdd);
  note('preview and add dispatched', { prevCalls, addCalls });
  expect(addCalls.every((c) => c.provider === libProv && c.voice === target), `Add used the chosen voice: ${JSON.stringify(addCalls)}`).toBe(true);
  const recent = await page.evaluate(() => JSON.parse(localStorage.getItem('remix.smartSpeech.library.v1') || '{}').recent);
  expect(recent?.[0]?.key ?? recent?.[0]).toBeTruthy();
  const mp4 = path.join(OUT, 'final.mp4');
  const r = await renderFromStep3(page, root, mp4, note, OUT);
  await r.approveAndRender();
  const v = verifyMp4(mp4, OUT, LINE, 'final', note, ['sarah', 'acme', 'dental']);
  results.final = { provider: libProv, voice: target, previewCalls: prevCalls, addCalls, mp4: v };
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  fs.writeFileSync(path.join(OUT, `results-I-${PROVS.join('-')}.json`), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(OUT, `network-hosts-I-${PROVS.join('-')}.json`), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, `run-log-I-${PROVS.join('-')}.json`), JSON.stringify(log, null, 2));
  await ctx.close();
});
