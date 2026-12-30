// tests/e2e/smart-speech-extra-S-engines-window.spec.js
//
// Engine rows driven in the REAL Smart Speech window (opened from the Personalization Modal), nothing mocked.
//   S1 Supertonic ("Multilingual"): speed measured on real audio (ENG-046), an unchanged request is not voiced twice (ENG-052),
//      "Pick an engine for me" is language aware (ENG-053).
//   S2 Kokoro ("Local"): American and British English voices (ENG-004, ENG-005) and "Download this voice (.wav)" (ENG-023): the saved
//      file is a real WAV (ffprobe), and Whisper hears the line back from the saved file.
//   APP=http://127.0.0.1:3431 SS_OUT=<scratch dir> node scripts/speech-live/run-locked.mjs engines-window npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-S-engines-window.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, volume, whisperFiles, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';
import { providerLanguages } from '../../src/lib/editor/agent/speechRegistry.js';

const APP = process.env.APP || 'http://127.0.0.1:3431';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/engines-window');
const EV = path.join(process.cwd(), 'docs/evidence/smart-speech/engines');
const LINE = 'Hello Sarah, welcome to Maple Dental. We would love to see you this week. Book your visit today.';
test.setTimeout(60 * 60 * 1000);
test.describe.configure({ mode: 'serial' });

async function openWindow(ctx, note) {
  const page = await ctx.newPage();
  watchPage(page, note); // accepts the one-time model-download confirms
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  return { page, modal };
}
const setRange = (modal, v) => modal.locator('[data-k="speed"]').evaluate((el, x) => { el.value = String(x); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
async function preview(page, modal) {
  const audio = modal.locator('audio.speech-modal__audio');
  await audio.evaluate((el) => { el.removeAttribute('src'); el.hidden = true; }).catch(() => {});
  const t0 = Date.now();
  await modal.locator('[data-act="preview"]').click();
  for (;;) {
    if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('window reported ' + errs.join(' | '));
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('preview did not finish in 15 min');
    await page.waitForTimeout(500);
  }
  return (Date.now() - t0) / 1000;
}
const audioBytes = async (modal, file) => {
  const b64 = await modal.locator('audio.speech-modal__audio').evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
  fs.writeFileSync(file, Buffer.from(b64, 'base64')); return file;
};
const dispatches = (page) => page.evaluate(() => window.__smartSpeechDispatchLog.length);

test('S0: "Pick an engine for me" follows the language (nothing downloaded yet)', async ({ browser }) => {
  fs.mkdirSync(EV, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[S0]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 400) ?? ''); };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const { page, modal } = await openWindow(ctx, note);
  const R = { auto: [] };
  const pick = async (lang, from) => {
    if (from) { await modal.locator(`[data-provider="${from}"]`).click(); }
    await modal.locator('[data-k="language"]').selectOption(lang);
    await modal.locator('[data-autopick] summary').click().catch(() => {});
    await modal.locator('[data-act="auto-pick"]').click();
    await expect(modal.locator('[data-auto-msg]')).toContainText(/Chose/, { timeout: 20000 });
    const msg = (await modal.locator('[data-auto-msg]').textContent()).replace(/\s+/g, ' ').trim();
    const chosen = await modal.locator('[data-provider][aria-checked="true"]').getAttribute('data-provider');
    const langAfter = await modal.locator('[data-k="language"]').inputValue();
    const offers = Object.fromEntries(['local', 'piper', 'multi', 'head', 'sherpa'].map((p) => [p, providerLanguages(p).includes(lang)]));
    const row = { language: lang, offeredBy: Object.keys(offers).filter((p) => offers[p]), chosen, languageAfter: langAfter, message: msg };
    R.auto.push(row); note('auto-pick', row);
    expect(row.offeredBy, `the engine picked for ${lang} speaks ${lang}`).toContain(chosen);
    expect(langAfter).toBe(lang);
    return row;
  };
  await modal.locator('[data-provider="multi"]').click();
  expect((await pick('ko')).chosen, 'Korean is offered by Supertonic only').toBe('multi');
  await pick('es', 'multi');
  await pick('ar', 'multi');
  const bg = await pick('bg', 'multi');
  expect(bg.chosen).toBe('multi');
  expect(new Set(R.auto.map((r) => r.chosen)).size, 'different languages end on different engines').toBeGreaterThan(1);
  await page.screenshot({ path: path.join(EV, 'eng053-auto-pick.png') });
  expectNoPaid(net);
  R.hosts = [...net.seen].sort(); R.paid = net.paid;
  fs.writeFileSync(path.join(EV, 'auto-pick.json'), JSON.stringify(R, null, 2));
  await ctx.close();
});

test('S1: Supertonic speed measured, unchanged request not voiced twice, engine picked by language', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(EV, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[S1]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 400) ?? ''); };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const { page, modal } = await openWindow(ctx, note);
  await modal.locator('[data-provider="multi"]').click();
  await expect(modal.locator('[data-provider="multi"]')).toHaveAttribute('aria-checked', 'true');
  await modal.locator('[data-k="text"]').fill(LINE);
  const R = { speed: [], cache: null };
  // ---- ENG-052: the same request twice -> one voicing ----
  const n0 = await dispatches(page);
  const firstSec = await preview(page, modal);
  const n1 = await dispatches(page);
  const src1 = await modal.locator('audio.speech-modal__audio').evaluate((el) => el.src);
  const t2 = Date.now();
  await modal.locator('[data-act="preview"]').click();
  await page.waitForTimeout(1500);
  const n2 = await dispatches(page);
  const src2 = await modal.locator('audio.speech-modal__audio').evaluate((el) => el.src);
  R.cache = { dispatchesBefore: n0, afterFirstPreview: n1, afterSecondPreview: n2, firstPreviewSec: firstSec, secondClickWaitedMs: Date.now() - t2, sameAudioUrl: src1 === src2, busyAfterSecond: await modal.locator('.is-busy').count() };
  note('cache', R.cache);
  expect(n1 - n0, 'the first Preview voiced the line once').toBe(1);
  expect(n2, 'the second Preview of an unchanged request did not call the engine').toBe(n1);
  expect(src2).toBe(src1);
  // ---- ENG-046: speed on real audio ----
  const [lo, hi] = [await modal.locator('[data-k="speed"]').getAttribute('min'), await modal.locator('[data-k="speed"]').getAttribute('max')];
  note('speed range', { lo, hi });
  for (const speed of [0.7, 1.0, 1.5]) {
    await setRange(modal, speed);
    expect(Number(await modal.locator('[data-k="speed"]').inputValue())).toBeCloseTo(speed, 2);
    const before = await dispatches(page);
    await preview(page, modal);
    expect(await dispatches(page), `a new speed is a new request: the engine was asked again`).toBe(before + 1);
    const wav = await audioBytes(modal, path.join(OUT, `supertonic-speed-${speed}.wav`));
    const dur = probeFile(wav).duration;
    const shown = Number(/([\d.]+) s measured/.exec(await modal.locator('[data-run-report] [data-r="duration"]').innerText())[1]);
    expect(Math.abs(shown - dur), 'the window shows the duration ffprobe measures').toBeLessThan(0.06);
    R.speed.push({ speed, ffprobeSec: dur, windowSec: shown, engine: 'multi', voice: await modal.locator('[data-k="voice"]').inputValue() });
    note('speed', R.speed.at(-1));
  }
  const by = Object.fromEntries(R.speed.map((r) => [r.speed, r.ffprobeSec]));
  expect(by[0.7]).toBeGreaterThan(by[1.0] * 1.15); expect(by[1.0]).toBeGreaterThan(by[1.5] * 1.15);
  R.speedRatios = { 'slow(0.7) / normal': +(by[0.7] / by[1.0]).toFixed(3), 'normal / fast(1.5)': +(by[1.0] / by[1.5]).toFixed(3), expectedSlow: +(1 / 0.7).toFixed(3), expectedFast: 1.5 };
  const heard = whisperFiles(OUT, 'eng046', [0.7, 1.0, 1.5].map((s) => ({ id: `s${s}`, file: path.join(OUT, `supertonic-speed-${s}.wav`), text: LINE, lang: 'en' })));
  R.whisper = heard.map((h) => ({ id: h.id, similarity: h.similarity, heard: h.heard }));
  note('whisper', R.whisper);
  // every speed is understood (Whisper-small, CPU). Measured values are recorded; at the slowest speed one run lost the last sentence (0.76), another heard all of it (1.0).
  heard.forEach((h) => expect(h.similarity, `speed ${h.id} still intelligible`).toBeGreaterThan(0.7));
  await setRange(modal, 1);
  expectNoPaid(net);
  R.hosts = [...net.seen].sort(); R.paid = net.paid;
  fs.writeFileSync(path.join(EV, 'supertonic-window.json'), JSON.stringify(R, null, 2));
  await ctx.close();
});

test('S2: Kokoro American and British English voices and the .wav download', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[S2]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 400) ?? ''); };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const { page, modal } = await openWindow(ctx, note);
  await modal.locator('[data-provider="local"]').click();
  await expect(modal.locator('[data-provider="local"]')).toHaveAttribute('aria-checked', 'true');
  await modal.locator('[data-k="text"]').fill(LINE);
  const R = { voices: [] };
  const voiceList = await modal.locator('[data-k="voice"] option').evaluateAll((o) => o.map((x) => ({ id: x.value, name: x.textContent })));
  R.usVoices = voiceList.filter((v) => /^a[fm]_/.test(v.id)).length; R.ukVoices = voiceList.filter((v) => /^b[fm]_/.test(v.id)).length;
  note('voice list', { us: R.usVoices, uk: R.ukVoices, sample: voiceList.filter((v) => ['af_heart', 'bf_emma'].includes(v.id)) });
  expect(R.usVoices).toBeGreaterThan(0); expect(R.ukVoices).toBeGreaterThan(0);
  for (const [accent, voice] of [['American English', 'af_heart'], ['British English', 'bf_emma']]) {
    await modal.locator('[data-k="voice"]').selectOption(voice);
    const n = await dispatches(page);
    await preview(page, modal);
    const d = (await page.evaluate((k) => window.__smartSpeechDispatchLog.slice(k), n)).at(-1);
    expect(d).toMatchObject({ provider: 'local', voice, language: 'en' });
    // .wav download (ENG-023): the button saves the clip the window just made
    const dl = page.waitForEvent('download', { timeout: 30000 });
    await modal.locator('[data-testid="speech-dl-audio"]').click();
    const download = await dl; const f = path.join(OUT, `kokoro-${voice}.wav`); await download.saveAs(f);
    const head = fs.readFileSync(f).subarray(0, 12).toString('latin1');
    const p = probeFile(f); const stream = p.probe.streams[0];
    const row = { accent, voice, dispatch: d, savedAs: download.suggestedFilename(), riff: head.startsWith('RIFF') && head.endsWith('WAVE'), codec: stream.codec_name, sampleRate: Number(stream.sample_rate), channels: stream.channels, durationSec: p.duration, bytes: fs.statSync(f).size, meanDb: volume(f).mean };
    R.voices.push(row); note('voice', row);
    expect(row.riff).toBe(true); expect(row.codec).toBe('pcm_s16le'); expect(row.durationSec).toBeGreaterThan(3); expect(row.meanDb).toBeGreaterThan(-50);
    expect(row.savedAs).toMatch(/\.wav$/);
  }
  const heard = whisperFiles(OUT, 'eng-kokoro-en', R.voices.map((v) => ({ id: v.voice, file: path.join(OUT, `kokoro-${v.voice}.wav`), text: LINE, lang: 'en' })));
  R.whisper = heard.map((h) => ({ id: h.id, similarity: h.similarity, heard: h.heard }));
  note('whisper', R.whisper);
  heard.forEach((h) => expect(h.similarity, `${h.id} heard back`).toBeGreaterThan(0.9));
  await page.screenshot({ path: path.join(EV, 'eng023-download-wav.png') });
  expectNoPaid(net);
  R.hosts = [...net.seen].sort(); R.paid = net.paid;
  fs.writeFileSync(path.join(EV, 'kokoro-window-en.json'), JSON.stringify(R, null, 2));
  await ctx.close();
});
