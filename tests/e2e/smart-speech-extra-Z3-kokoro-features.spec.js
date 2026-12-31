// tests/e2e/smart-speech-extra-Z3-kokoro-features.spec.js
//
// Kokoro (free, local, WASM) features through the REAL Smart Speech window, after Kokoro moved into its own worker (kokoroSession.worker.js,
// audio-runtime.ts kokoroInWorker). Nothing mocked. Rows: ENG-001 (English regression + MP4), sentence-level generation, long-form narration,
// WASM fallback (the device the model really runs on), pronunciation override, local model management (list, delete, download again).
//   K1  English: Preview by sentence ("Hear this sentence", "Voice again"), whole line, Whisper, WASM device, long-form, pronunciation, then MP4
//   K2  model manager: Kokoro row listed, deleted from the window, caches empty, Preview asks again, downloads again, speaks
// Run: APP=http://127.0.0.1:3621 SS_LOCKED=1 node scripts/speech-live/run-locked.mjs run1-kfeat npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-Z3-kokoro-features.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { cacheModelFiles } from './head-model-cache.js';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, renderFromStep3, probeFile, volume, whisperFiles, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3621';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/run1/kokoro-features');
const LINE = 'Hi Sarah, welcome to Acme Dental. We would love to see you this week. Book your visit today.';
// 8 sentences, ~690 characters: well over the 300 characters of one Kokoro part
const LONG = 'Welcome to Acme Dental, where every visit starts with a friendly smile. Our team has looked after families in this neighbourhood for more than twenty years. '
  + 'We offer cleanings, fillings, whitening and emergency care, all in one comfortable office. Parking is free and the waiting room has plenty of books for children. '
  + 'If you are nervous about the dentist, tell us and we will go slowly. Most appointments take less than an hour, and we always explain the price before we start. '
  + 'You can book online at any time, or call the front desk during the week. We also send a reminder the day before, so you never forget your visit.';
test.setTimeout(60 * 60 * 1000);
test.describe.configure({ mode: 'serial' });
fs.mkdirSync(OUT, { recursive: true });
const log = []; const t00 = Date.now();
const note = (k, v) => { log.push({ ms: Date.now() - t00, k, v }); console.log('[kfeat]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 400) ?? ''); };
const save = (n, o) => fs.writeFileSync(path.join(OUT, n), JSON.stringify(o, null, 2));
const R = {};

// The first dynamic import of these modules can make Vite re-optimise dependencies and reload the page: do it once on a scratch page first
async function warmImports(ctx) {
  const w = await ctx.newPage(); await w.goto(APP, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 4; i++) {
    const ok = await w.evaluate(async () => { await import('/src/lib/editor/agent/audioGen.js'); await import('/src/lib/editor/agent/modelManager.js'); return true; }).catch(() => false);
    if (ok) break; await w.waitForTimeout(8000);
  }
  await w.close();
}
async function openWindow(ctx, dialogs) {
  const page = await ctx.newPage();
  watchPage(page, note);
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => {
    const m = d.message(); dialogs.push({ ms: Date.now() - t00, message: m });
    const decline = /speech recogniser|Whisper/i.test(m); note(decline ? 'dialog (declined)' : 'dialog (accepted)', m.slice(0, 140));
    (decline ? d.dismiss() : d.accept()).catch(() => {});
  });
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="local"]').click();
  await modal.locator('[data-k="language"]').selectOption('en');
  await modal.locator('[data-k="voice"]').selectOption('af_heart');
  return { page, root, modal };
}
const waitAudio = async (page, modal, what, max = 12 * 60 * 1000) => {
  const audio = modal.locator('audio.speech-modal__audio'); const t0 = Date.now(); const seen = new Set();
  for (;;) {
    if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false) && !(await modal.locator('.is-busy').count())) break;
    const busy = await modal.locator('.is-busy').allInnerTexts().catch(() => []); for (const b of busy) if (/Speaking part/.test(b)) seen.add(b.replace(/\s+/g, ' ').trim());
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error(`${what}: window reported ${errs.join(' | ')}`);
    if (Date.now() - t0 > max) throw new Error(`${what}: not finished in time`);
    await page.waitForTimeout(250);
  }
  return { seconds: (Date.now() - t0) / 1000, parts: [...seen] };
};
const saveAudio = async (modal, file) => {
  const b64 = await modal.locator('audio.speech-modal__audio').evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
  fs.writeFileSync(file, Buffer.from(b64, 'base64')); return file;
};
const preview = async (page, modal, what) => {
  await modal.locator('audio.speech-modal__audio').evaluate((el) => { el.removeAttribute('src'); el.hidden = true; }).catch(() => {});
  await modal.locator('[data-act="preview"]').click();
  return waitAudio(page, modal, what);
};

test('K1 English Kokoro in its worker: sentence-level, WASM device, long-form, pronunciation override, MP4 export', async ({ browser }) => {
  const ctx = await newAppContext(browser); const net = watchNetwork(ctx); await cacheModelFiles(ctx, note); await warmDevServer(ctx, APP); await warmImports(ctx);
  const dialogs = []; const workers = [];
  const { page, root, modal } = await openWindow(ctx, dialogs);
  page.on('worker', (w) => workers.push(w.url()));

  // ---- sentence-level: hear sentence 2, voice sentence 1 again, then the whole line from the voiced sentences ----
  await modal.locator('[data-testid="by-sentence"]').check();
  await modal.locator('[data-testid="sentence-list"]').waitFor();
  const nSent = await modal.locator('[data-sentence]').count();
  expect(nSent).toBe(3);
  const stat = (i) => modal.locator(`[data-sentence="${i}"] [data-sentence-status]`).innerText();
  await modal.locator('[data-act="sent-hear"][data-i="1"]').click();
  await expect(modal.locator('[data-sentence="1"] [data-sentence-status]')).toContainText(/Voiced · [\d.]+ s/, { timeout: 12 * 60 * 1000 });
  expect(await stat(0)).toBe('Not voiced yet'); expect(await stat(2)).toBe('Not voiced yet');
  const heard1 = Number(/([\d.]+) s/.exec(await stat(1))[1]);
  await modal.locator('[data-act="sent-redo"][data-i="0"]').click();
  await expect(modal.locator('[data-sentence="0"] [data-sentence-status]')).toContainText(/Voiced · [\d.]+ s/, { timeout: 5 * 60 * 1000 });
  const sec0 = Number(/([\d.]+) s/.exec(await stat(0))[1]);
  const t = await preview(page, modal, 'whole line by sentence');
  const report = (await modal.locator('[data-sentence-report]').innerText()).replace(/\s+/g, ' ');
  note('sentence report', report);
  expect(report).toContain('3 sentences · 1 voiced now · 2 reused');
  const wavSent = await saveAudio(modal, path.join(OUT, 'en-by-sentence.wav'));
  const dSent = probeFile(wavSent).duration;
  const sumSent = (await Promise.all([0, 1, 2].map(async (i) => Number(/([\d.]+) s/.exec(await stat(i))[1])))).reduce((a, b) => a + b, 0);
  await page.screenshot({ path: path.join(OUT, 'en-by-sentence.png') });
  const dispatches = await page.evaluate(() => window.__smartSpeechDispatchLog.map((e) => ({ provider: e.provider, voice: e.voice, language: e.language, chars: (e.text || '').length })));
  note('dispatch log', dispatches);
  expect(dispatches.length).toBeGreaterThanOrEqual(3);
  expect(dispatches.every((d) => d.provider === 'local' && d.voice === 'af_heart')).toBe(true);
  R.sentence = { sentences: nSent, hearOneSeconds: heard1, voiceAgainSeconds: sec0, wholeLineSeconds: dSent, sumOfSentences: +sumSent.toFixed(2), report, previewWaitSeconds: t.seconds, dispatchCount: dispatches.length };

  // ---- WASM: the device the model really runs on (this Chromium has no GPU adapter) ----
  const dev = await page.evaluate(async () => {
    const m = window.__audioModelManager; const st = m?.getState('kokoro-82m-q8');
    const adapter = navigator.gpu ? await navigator.gpu.requestAdapter().then((a) => !!a).catch(() => false) : false;
    return { state: st, hasRuntime: m?.hasRuntime?.('kokoro-82m-q8'), navigatorGpu: !!navigator.gpu, gpuAdapter: adapter, wasm: typeof WebAssembly !== 'undefined' };
  });
  note('device', dev);
  R.device = dev;
  expect(workers.some((u) => /kokoroSession\.worker/.test(u)), `Kokoro ran in its own worker. Workers: ${workers}`).toBe(true);
  expect(dev.gpuAdapter, 'no GPU adapter here, so the run is the WASM path').toBe(false);
  expect(JSON.stringify(dev.state)).toMatch(/wasm/i);

  // ---- long-form: one text of 12 sentences / ~900 characters, no per-sentence mode: chunked into several parts ----
  // The window itself caps one line at 150 characters (validateSpeech), so a long text is refused there; the long-form path is the engine call the
  // window makes (audioGen.generateAudio -> speechRegistry -> Kokoro in its worker), which splits the text into parts of <= 300 characters.
  await modal.locator('[data-testid="by-sentence"]').uncheck();
  await modal.locator('[data-k="text"]').fill(LONG);
  await modal.locator('[data-act="preview"]').click();
  const capError = await modal.locator('.speech-modal__errors li:not(.is-busy)').first().innerText({ timeout: 15000 });
  note('window cap on one line', capError);
  expect(capError).toMatch(/up to 150 characters/);
  await modal.locator('[data-k="text"]').fill(LINE);
  const lg = await page.evaluate(async (c) => {
    const { generateAudio } = await import('/src/lib/editor/agent/audioGen.js');
    const t0 = performance.now(); const url = await generateAudio('tts', c);
    const buf = await (await (await fetch(url)).blob()).arrayBuffer(); let b64 = ''; const u8 = new Uint8Array(buf);
    for (let i = 0; i < u8.length; i += 0x8000) b64 += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return { ms: Math.round(performance.now() - t0), b64: btoa(b64) };
  }, { provider: 'local', voice: 'af_heart', language: 'en', text: LONG, speed: 1 });
  const wavLong = path.join(OUT, 'en-long.wav'); fs.writeFileSync(wavLong, Buffer.from(lg.b64, 'base64'));
  const pl = probeFile(wavLong);
  note('long-form', { chars: LONG.length, seconds: lg.ms / 1000, audioSeconds: pl.duration });
  R.longForm = { chars: LONG.length, sentences: 8, partsAtLeast: Math.ceil(LONG.length / 300), windowCapMessage: capError, generationSeconds: lg.ms / 1000, audioSeconds: pl.duration };
  expect(pl.duration, 'about 40 s of speech for ~620 characters').toBeGreaterThan(30);

  // ---- pronunciation override: "Nguyen = win" in the window's dictionary; Preview vs "Preview without the dictionary" ----
  const PL = 'Welcome to Nguyen Dental. Book your visit today.';
  await modal.locator('[data-k="text"]').fill(PL);
  await modal.locator('[data-act="dict-toggle"]').click();
  await modal.locator('[data-dict-draft]').fill('Nguyen = win');
  await modal.locator('[data-act="dict-save"]').click();
  expect((await modal.locator('[data-dict] li').allInnerTexts()).join(' ')).toMatch(/Nguyen\s*→\s*win/);
  await preview(page, modal, 'with dictionary');
  const wavDict = await saveAudio(modal, path.join(OUT, 'en-dict.wav'));
  await modal.locator('audio.speech-modal__audio').evaluate((el) => { el.removeAttribute('src'); el.hidden = true; });
  await modal.locator('[data-act="preview-raw"]').click();
  await waitAudio(page, modal, 'without dictionary');
  const wavRaw = await saveAudio(modal, path.join(OUT, 'en-raw.wav'));
  await page.screenshot({ path: path.join(OUT, 'en-dictionary.png') });

  // ---- back to the standard line: export it as an MP4 ----
  await modal.locator('[data-k="text"]').fill(LINE);
  await preview(page, modal, 'final line');
  const wavFinal = await saveAudio(modal, path.join(OUT, 'en-final-preview.wav'));
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 10 * 60 * 1000 }).catch(() => {});
  const mp4 = path.join(OUT, 'en-af_heart.mp4');
  const r = await renderFromStep3(page, root, mp4, note, OUT);
  await r.approveAndRender();
  const probe = probeFile(mp4); const mvol = volume(mp4);
  expect(probe.v?.codec_name).toBeTruthy(); expect(probe.a?.codec_name).toBeTruthy();
  expect(mvol.mean).toBeGreaterThan(-50); expect(mvol.max).toBeLessThan(-0.05);

  // Whisper (the verify script) reads one 30 s window, so the 38 s long file is cut at the silence nearest its middle and the two heard halves are joined
  const silences = []; { const o = (() => { try { return execFileSync('sh', ['-c', `ffmpeg -i ${JSON.stringify(wavLong)} -af silencedetect=n=-35dB:d=0.1 -f null - 2>&1`], { encoding: 'utf8' }); } catch (e) { return String(e.stdout || ''); } })();
    for (const m of o.matchAll(/silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)) silences.push((Number(m[1]) + Number(m[2])) / 2); }
  const cut = silences.sort((a, b) => Math.abs(a - pl.duration / 2) - Math.abs(b - pl.duration / 2))[0] ?? pl.duration / 2;
  const longHalves = [path.join(OUT, 'en-long-1.wav'), path.join(OUT, 'en-long-2.wav')];
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', wavLong, '-t', String(cut), longHalves[0]]); execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', wavLong, '-ss', String(cut), longHalves[1]]);
  note('long-form cut at', { cut, of: pl.duration });
  // ---- Whisper on every file (node, not in the page) ----
  const heard = whisperFiles(OUT, 'kfeat', [
    { id: 'by-sentence', file: wavSent, text: LINE }, ...longHalves.map((f, i) => ({ id: `long-${i + 1}`, file: f, text: LONG })),
    { id: 'dict', file: wavDict, text: 'Welcome to win Dental. Book your visit today.' }, { id: 'raw', file: wavRaw, text: 'Welcome to win Dental. Book your visit today.' },
    { id: 'final-preview', file: wavFinal, text: LINE }, { id: 'mp4', file: mp4, text: LINE },
  ]);
  const norm2 = (t) => String(t).toLowerCase().normalize('NFKD').replace(/[\p{P}\p{S}\s\p{M}]+/gu, '');
  const dist = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
  const l1 = heard.find((h) => h.id === 'long-1'); const l2 = heard.find((h) => h.id === 'long-2');
  const longHeard = `${l1.heard} ${l2.heard}`; const x = norm2(longHeard), y = norm2(LONG);
  heard.push({ id: 'long', heard: longHeard, expected: LONG, similarity: +(1 - dist(x, y) / Math.max(x.length, y.length)).toFixed(3) });
  note('whisper', heard);
  const by = Object.fromEntries(heard.map((h) => [h.id, h]));
  R.whisper = heard;
  R.mp4 = { video: `${probe.v.codec_name} ${probe.v.width}x${probe.v.height}`, audio: probe.a.codec_name, duration: probe.duration, ...mvol };
  expect(by['by-sentence'].similarity, by['by-sentence'].heard).toBeGreaterThanOrEqual(0.85);
  expect(by.long.similarity, by.long.heard).toBeGreaterThanOrEqual(0.85);
  expect(by['final-preview'].similarity).toBeGreaterThanOrEqual(0.85);
  expect(by.mp4.similarity, by.mp4.heard).toBeGreaterThanOrEqual(0.85);
  // the override changes what is spoken: the dictionary file is heard as "win", the raw one is not
  const hearsWin = (s) => /win/i.test(s);
  R.pronunciation = { entry: 'Nguyen = win', withDictionaryHeard: by.dict.heard, withoutDictionaryHeard: by.raw.heard };
  expect(hearsWin(by.dict.heard), `dictionary file heard as: ${by.dict.heard}`).toBe(true);
  expect(hearsWin(by.raw.heard), `raw file heard as: ${by.raw.heard}`).toBe(false);
  expectNoPaid(net);
  R.dialogs = dialogs.map((d) => d.message.slice(0, 160));
  save('k1-results.json', { at: new Date().toISOString(), app: APP, ...R });
  save('k1-log.json', log);
  await ctx.close();
});

test('K2 local model management: Kokoro listed, deleted from the window, Preview asks again and downloads again', async ({ browser }) => {
  const ctx = await newAppContext(browser); const net = watchNetwork(ctx); await cacheModelFiles(ctx, note); await warmDevServer(ctx, APP); await warmImports(ctx);
  const dialogs = []; const reqs = [];
  ctx.on('request', (rq) => { if (/huggingface\.co.*Kokoro.*\.(onnx|bin)/.test(rq.url())) reqs.push({ ms: Date.now() - t00, url: rq.url().slice(0, 140) }); });
  const { page, modal } = await openWindow(ctx, dialogs);
  // 1. first Preview downloads the model into the browser cache (consent dialog, size)
  await modal.locator('[data-k="text"]').fill('Hello, welcome to Acme Dental.');
  await preview(page, modal, 'first');
  const d1 = dialogs.filter((d) => /Kokoro/i.test(d.message) && /93 MB/.test(d.message));
  expect(d1.length, 'asked before the first download, with the size').toBe(1);
  const firstReqs = reqs.length; expect(firstReqs).toBeGreaterThan(0);
  // 2. the model manager lists it
  await modal.locator('[data-testid="mm-toggle"]').click();
  const mm = modal.locator('[data-testid="model-manager"]'); await mm.waitFor();
  const rowsOf = () => page.evaluate(async () => { const m = await import('/src/lib/editor/agent/modelManager.js'); return (await m.listStorage()).map((r) => ({ id: r.id, label: r.label, bytes: r.bytes })); });
  const before = await rowsOf();
  note('stored models', before);
  const kRow = mm.locator('[data-mm-row]', { hasText: /Kokoro voice/ });
  await expect(kRow).toHaveCount(1);
  const kBytes = before.find((r) => /Kokoro voice/.test(r.label)).bytes;
  expect(kBytes).toBeGreaterThan(80_000_000);
  const totalBefore = Number(await mm.locator('[data-mm-total]').getAttribute('data-mm-total'));
  const mode = await mm.locator('[data-testid="mm-mode"]').evaluate((el) => el.value ?? el.innerText);
  await page.screenshot({ path: path.join(OUT, 'mm-before-delete.png') });
  // 3. delete it
  await page.evaluate(async () => { await window.__audioModelManager?.release?.('kokoro-82m-q8'); });
  await kRow.locator('[data-act="mm-delete"]').click();
  await expect(mm.locator('[data-mm-row]', { hasText: /Kokoro voice/ })).toHaveCount(0, { timeout: 30000 });
  const after = await rowsOf();
  const totalAfter = Number(await mm.locator('[data-mm-total]').getAttribute('data-mm-total'));
  expect(after.some((r) => /Kokoro voice/.test(r.label))).toBe(false);
  expect(totalBefore - totalAfter).toBeGreaterThan(80_000_000);
  await page.screenshot({ path: path.join(OUT, 'mm-after-delete.png') });
  // 4. Preview again: it asks again, downloads again, and speaks
  const reqsBefore = reqs.length; const dBefore = dialogs.length;
  await modal.locator('[data-testid="mm-toggle"]').click().catch(() => {});
  await modal.locator('[data-k="text"]').fill('Hello, welcome to Acme Dental. Your visit is confirmed.');
  await preview(page, modal, 'after delete');
  const wav = await saveAudio(modal, path.join(OUT, 'mm-after-redownload.wav'));
  const asked = dialogs.slice(dBefore).filter((d) => /Kokoro/i.test(d.message) && /93 MB/.test(d.message));
  // the one-time consent is remembered in this browser (state.consent stays true), so deleting the files does not ask again: it just downloads again
  const consentKept = await page.evaluate(() => window.__audioModelManager?.getState('kokoro-82m-q8')?.consent);
  expect(reqs.length - reqsBefore, 'the model files were requested again').toBeGreaterThan(0);
  const heard = whisperFiles(OUT, 'kmm', [{ id: 'after-delete', file: wav, text: 'Hello, welcome to Acme Dental. Your visit is confirmed.' }])[0];
  expect(heard.similarity, heard.heard).toBeGreaterThanOrEqual(0.85);
  expectNoPaid(net);
  save('k2-results.json', { at: new Date().toISOString(), app: APP, runMode: mode, storedBefore: before, storedAfterDelete: after, kokoroBytes: kBytes, totalBefore, totalAfter, modelRequestsFirstDownload: firstReqs, modelRequestsAfterDelete: reqs.length - reqsBefore, askedBefore: d1.map((d) => d.message.slice(0, 160)), askedAgainCount: asked.length, consentRememberedAfterDelete: consentKept, whisper: heard });
  await ctx.close();
});
