// tests/e2e/smart-speech-extra-P-provider-card.spec.js
//
// PROV rows 001-029 and 035-043 in the REAL Smart Speech window (opened from the Personalization Modal). Nothing mocked.
//   per engine: the "About this engine" card shows every provider field; a real line is made; "Last line" (read from the finished audio) is
//   compared with ffprobe of the same audio (sample rate, duration, format); the progress text seen while the model downloads; Cancel stops
//   the engine mid-download; a blocked download shows the error, changes nothing and calls no paid host; the retry works.
//   auto selection: by language, by voice, by needed functionality, by timestamp precision, by downloaded models, by hardware and memory.
// SS_PROVIDERS=piper,head,multi (default) · APP=http://127.0.0.1:3222 · run under the machine-wide lock:
//   node scripts/speech-live/run-locked.mjs w3-lang npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-P
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3222';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-languages-library/provider-card');
const PROVS = (process.env.SS_PROVIDERS || 'piper,head,multi').split(',');
const LINE = 'Hi Sarah, welcome to Acme Dental.';
const FIELDS = ['providerId', 'modelId', 'modelVersion', 'languages', 'locales', 'voices', 'characteristics', 'accents', 'environments', 'hardware', 'downloadSize', 'downloadState', 'synthesis', 'duration', 'sampleRate', 'format', 'wordTimestamps', 'phonemeTimestamps', 'visemeTimestamps', 'timestampSource', 'speed', 'pitch', 'expression', 'pronunciation', 'streaming', 'batch', 'progress', 'cancel', 'errors'];
// what each engine really is (typed here from the engines' own documentation, not read back from the card)
const EXPECT = {
  piper: { words: /aligning/i, phonemes: /^No/, visemes: /^No/, env: /WASM/, src: /aligned after speech/i, minVoices: 100, speed: /0\.6x to 1\.6x/ },
  head: { words: /measured by the engine itself/i, phonemes: /^Yes/, visemes: /^Yes/, env: /WASM/, src: /native/i, minVoices: 15, speed: /0\.6x to 1\.5x/ },
  multi: { words: /aligning/i, phonemes: /^No/, visemes: /^No/, env: /WASM/, src: /aligned after speech/i, minVoices: 10, speed: /0\.5x to 2x/ },
  local: { words: /aligning/i, phonemes: /^No/, visemes: /^No/, env: /WebGPU or WASM/, src: /aligned after speech/i, minVoices: 20, speed: /0\.6x to 1\.5x/ },
  sherpa: { words: /aligning/i, phonemes: /^No/, visemes: /^No/, env: /WASM/, src: /aligned after speech/i, minVoices: 20, speed: /0\.6x to 1\.5x/ },
};
test.setTimeout(120 * 60 * 1000);

test('P: provider card, measured output, progress, cancel, error, retry and automatic selection in the real window', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[P]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 400) ?? ''); };
  const ctx = await newAppContext(browser);
  await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  const audio = modal.locator('audio.speech-modal__audio');
  const R = { cards: {}, runs: {}, cancel: null, error: null, auto: {} };
  const card = async () => Object.fromEntries(await modal.locator('[data-prov-card] [data-field]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-field'), e.querySelector('dd').textContent])));
  const clearAudio = () => audio.evaluate((el) => { el.removeAttribute('src'); el.hidden = true; }).catch(() => {});
  const waitAudio = async (what, ms = 10 * 60 * 1000) => {
    const t0 = Date.now(); const pcts = []; const texts = new Set();
    for (;;) {
      if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) return { seconds: (Date.now() - t0) / 1000, pcts, texts: [...texts] };
      const busy = modal.locator('.is-busy');
      if (await busy.count()) { const t = await busy.first().innerText().catch(() => ''); const pc = await busy.first().getAttribute('data-progress').catch(() => null); if (t) texts.add(t.replace(/\d+/g, 'N')); if (pc) pcts.push(Number(pc)); }
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) throw new Error(`${what}: window reported ${errs.join(' | ')}`);
      if (Date.now() - t0 > ms) throw new Error(`${what}: not finished`);
      await page.waitForTimeout(250);
    }
  };

  // ---- per engine: card, a real line, the measured report vs ffprobe ------------------------------------------------------------------
  for (const prov of PROVS) {
    await modal.locator(`[data-provider="${prov}"]`).click();
    await expect(modal.locator(`[data-provider="${prov}"]`)).toHaveAttribute('aria-checked', 'true');
    await modal.locator('[data-k="text"]').fill(LINE);
    const before = await card();
    expect(Object.keys(before).sort(), `${prov}: every provider field is on the card`).toEqual([...FIELDS].sort());
    const e = EXPECT[prov];
    expect(before.providerId).toBe(prov);
    expect(before.wordTimestamps).toMatch(e.words);
    expect(before.phonemeTimestamps).toMatch(e.phonemes);
    expect(before.visemeTimestamps).toMatch(e.visemes);
    expect(before.environments).toMatch(e.env);
    expect(before.timestampSource).toMatch(e.src);
    expect(before.speed).toMatch(e.speed);
    expect(before.pitch).toMatch(/^No/);
    expect(before.expression).toMatch(/^No/);
    expect(before.pronunciation).toMatch(/^Yes/);
    expect(before.streaming).toMatch(/^No/);
    expect(Number(/^(\d+) in total/.exec(before.voices)?.[1])).toBeGreaterThanOrEqual(e.minVoices);
    expect(before.downloadState, `${prov}: nothing downloaded yet in this fresh browser`).toMatch(/Not downloaded/);
    expect(Number(/^(\d+) MB/.exec(before.downloadSize)?.[1])).toBeGreaterThan(0);
    // the number the card shows is the number the model-status line shows
    const statusLine = await modal.locator('[data-model-status]').innerText();
    expect(statusLine).toContain(`${/^(\d+) MB/.exec(before.downloadSize)[1]} MB`);
    await page.screenshot({ path: path.join(OUT, `card-${prov}.png`) });
    await clearAudio();
    const g0 = await page.evaluate(() => window.__smartSpeechDispatchLog.length);
    await modal.locator('[data-act="preview"]').click();
    const w = await waitAudio(prov);
    const calls = (await page.evaluate(() => window.__smartSpeechDispatchLog.map((x) => ({ ...x })))).slice(g0);
    expect(calls.length).toBeGreaterThanOrEqual(1);
    expect(calls.every((c) => c.provider === prov)).toBe(true);
    // measured report vs the same audio read by ffprobe
    const rep = modal.locator('[data-run-report]');
    await rep.waitFor({ timeout: 10000 });
    const shown = { engine: await rep.locator('[data-r="engine"]').innerText(), duration: await rep.locator('[data-r="duration"]').innerText(), sampleRate: await rep.locator('[data-r="sampleRate"]').innerText(), format: await rep.locator('[data-r="format"]').innerText(), took: await rep.locator('[data-r="took"]').innerText(), progress: await rep.locator('[data-r="progress"]').innerText().catch(() => '') };
    const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
    const wav = path.join(OUT, `line-${prov}.wav`); fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
    const pr = probeFile(wav);
    const sr = Number(pr.a.sample_rate);
    expect(Number(/(\d+) Hz/.exec(shown.sampleRate)?.[1]), `${prov}: the window's sample rate is the file's`).toBe(sr);
    expect(Math.abs(Number(/([\d.]+) s measured/.exec(shown.duration)?.[1]) - pr.duration), `${prov}: the window's duration is the file's`).toBeLessThan(0.06);
    expect(shown.format).toMatch(/^WAV/);
    expect(shown.engine).toContain(prov === 'multi' ? 'Multilingual' : prov === 'head' ? 'Timed' : 'Piper');
    // timing the engine itself reported for exactly this audio (nothing for engines that do not measure it)
    const native = await audio.evaluate(async (el) => { const t = (await import('/src/lib/editor/agent/speechNativeTiming.js')).nativeTimingFor(el.src); return t ? { words: (t.words || []).length, phonemes: (t.phonemes || []).length, visemes: (t.visemes || []).length, source: t.source ?? null, keys: Object.keys(t) } : null; });
    note(`${prov} native timing`, native);
    if (prov === 'head') { expect(native?.words, 'Timed: words measured by the engine').toBeGreaterThan(3); expect(native?.phonemes, 'Timed: phonemes measured by the engine').toBeGreaterThan(5); expect(native?.visemes, 'Timed: visemes measured by the engine').toBeGreaterThan(5); }
    else expect(native, `${prov}: no native timing is reported, so none is claimed`).toBeNull();
    const after = await card();
    expect(after.downloadState, `${prov}: shown as downloaded after a real line`).toMatch(/^Downloaded/);
    R.cards[prov] = { before, after };
    R.runs[prov] = { native, shown, ffprobe: { sampleRate: sr, duration: pr.duration, codec: pr.a.codec_name, channels: pr.a.channels }, seconds: w.seconds, downloadProgressPercentsSeen: [...new Set(w.pcts)].slice(0, 40), busyTexts: w.texts, dispatched: calls };
    note(`${prov} run`, R.runs[prov]);
    await page.screenshot({ path: path.join(OUT, `last-line-${prov}.png`) });
  }
  const progressed = Object.entries(R.runs).filter(([, r]) => r.downloadProgressPercentsSeen.length >= 2);
  if (PROVS.some((p) => p !== 'head')) expect(progressed.length, `a model download showed a rising percentage for at least one engine: ${JSON.stringify(Object.fromEntries(Object.entries(R.runs).map(([k, r]) => [k, r.downloadProgressPercentsSeen])))}`).toBeGreaterThanOrEqual(1);

  if (PROVS.includes('piper')) {
  // ---- cancel, error and retry on a Piper voice that is not downloaded yet -----------------------------------------------------------
  await modal.locator('[data-provider="piper"]').click();
  const piperVoices = await modal.locator('[data-k="voice"] option').evaluateAll((os) => os.map((o) => o.value));
  const fresh = piperVoices.filter((v) => v.startsWith('en_') && !/lessac/.test(v))[3] || piperVoices[5];
  await modal.locator('[data-k="voice"]').selectOption(fresh);
  await modal.locator('[data-k="text"]').fill(LINE);
  await clearAudio();
  expect(await modal.locator('[data-model-status]').getAttribute('data-model-status')).toBe('not-downloaded');
  const dispatchedBefore = await page.evaluate(() => window.__smartSpeechDispatchLog.length);
  await modal.locator('[data-act="preview"]').click();
  await modal.locator('.is-busy').waitFor({ timeout: 20000 });
  await modal.locator('[data-act="cancel-gen"]').click({ timeout: 20000 });
  await page.waitForTimeout(2500);
  const afterCancel = { busy: await modal.locator('.is-busy').count(), errors: await modal.locator('.speech-modal__errors li').allTextContents(), audio: await audio.evaluate((el) => !el.hidden && !!el.src), status: await modal.locator('[data-model-status]').getAttribute('data-model-status'), provider: await modal.locator('[data-provider="piper"]').getAttribute('aria-checked'), voice: await modal.locator('[data-k="voice"]').inputValue() };
  note('after Cancel', afterCancel);
  R.cancel = afterCancel;
  expect(afterCancel.busy, 'the engine stopped').toBe(0);
  expect(afterCancel.audio, 'no audio was produced').toBe(false);
  expect(afterCancel.errors.join(' ')).toMatch(/cancel|stopped/i);
  expect(afterCancel.status, 'a cancelled download is not shown as downloaded').toBe('not-downloaded');
  expect(afterCancel.voice).toBe(fresh);
  expect(afterCancel.provider).toBe('true');
  await page.screenshot({ path: path.join(OUT, 'cancelled.png') });

  // error: the voice file host is blocked, so the download fails
  await ctx.route(/huggingface\.co|hf\.co/, (r) => r.abort('failed'));
  await modal.locator('[data-act="preview"]').click();
  await modal.locator('.speech-modal__errors li:not(.is-busy)').first().waitFor({ timeout: 120000 });
  const errText = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents();
  const afterErr = { errors: errText, provider: await modal.locator('[data-provider="piper"]').getAttribute('aria-checked'), voice: await modal.locator('[data-k="voice"]').inputValue(), audio: await audio.evaluate((el) => !el.hidden && !!el.src), status: await modal.locator('[data-model-status]').getAttribute('data-model-status') };
  note('after blocked download', afterErr);
  R.error = afterErr;
  expect(afterErr.errors.join(' ').length).toBeGreaterThan(10);
  expect(afterErr.provider).toBe('true'); expect(afterErr.voice).toBe(fresh); expect(afterErr.audio).toBe(false); expect(afterErr.status).toBe('not-downloaded');
  await page.screenshot({ path: path.join(OUT, 'error-blocked.png') });
  expect(net.paid, 'no paid host was called by the failure').toEqual([]);
  await ctx.unroute(/huggingface\.co|hf\.co/);
  // retry: the same click now works
  await modal.locator('[data-act="preview"]').click();
  await waitAudio('retry');
  R.retry = { audio: true, status: await modal.locator('[data-model-status]').getAttribute('data-model-status') };
  expect(R.retry.status).toBe('downloaded');

  }

  // ---- automatic selection through the window's own "Pick an engine for me" ----------------------------------------------------------------
  const pick = async ({ language, wants = {}, voice, provider }) => {
    if (provider) await modal.locator(`[data-provider="${provider}"]`).click();
    if (language && (await modal.locator('[data-k="language"]').count())) await modal.locator('[data-k="language"]').selectOption(language);
    if (voice) await modal.locator('[data-k="voice"]').selectOption(voice);
    await modal.locator('[data-autopick] summary').click().catch(() => {});
    for (const k of ['visemes', 'phonemes', 'speed', 'pronunciation', 'installed', 'keepVoice']) {
      const cb = modal.locator(`[data-auto-need="${k}"]`); if (!(await cb.isVisible().catch(() => false))) await modal.locator('[data-autopick] summary').click();
      await cb.setChecked(!!wants[k]);
    }
    await modal.locator('[data-auto-needs]').setChecked(!!wants.native);
    await modal.locator('[data-act="auto-pick"]').click();
    const msg = await modal.locator('[data-auto-msg]').textContent();
    const chosen = await modal.locator('[data-provider][aria-checked="true"]').getAttribute('data-provider').catch(() => null);
    const out = { msg, chosen, language: await modal.locator('[data-k="language"]').inputValue().catch(() => 'en'), voice: await modal.locator('[data-k="voice"]').inputValue() };
    return out;
  };
  // by language: Icelandic is only offered by Piper; Korean only by Multilingual
  // by language: Korean is offered only by Multilingual, Icelandic only by Piper
  R.auto.byLanguageKo = await pick({ provider: 'multi', language: 'ko' });
  expect(R.auto.byLanguageKo.chosen).toBe('multi'); expect(R.auto.byLanguageKo.msg).toMatch(/Korean/);
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="language"]').selectOption('is');
  R.auto.byLanguageIs = await pick({ language: 'is' });
  expect(R.auto.byLanguageIs.chosen).toBe('piper'); expect(R.auto.byLanguageIs.msg).toMatch(/Icelandic/);
  // by voice: F1 exists only in Multilingual
  await modal.locator('[data-provider="multi"]').click(); await modal.locator('[data-k="language"]').selectOption('en'); await modal.locator('[data-k="voice"]').selectOption('F1');
  await modal.locator('[data-provider="head"]').click();
  await modal.locator('[data-k="voice"]').selectOption('af_heart');
  R.auto.byVoice = await pick({ wants: { keepVoice: true } });
  expect(['head', 'local', 'sherpa']).toContain(R.auto.byVoice.chosen); expect(R.auto.byVoice.voice).toBe('af_heart');
  // by requested functionality: mouth shapes need a voice that measures them (Timed)
  R.auto.byVisemes = await pick({ provider: 'piper', wants: { visemes: true } });
  expect(R.auto.byVisemes.chosen).toBe('head'); expect(R.auto.byVisemes.msg).toMatch(/measures word timing itself/);
  // by timestamp precision
  R.auto.byTimestamps = await pick({ provider: 'multi', wants: { native: true } });
  expect(R.auto.byTimestamps.chosen).toBe('head');
  // by what is already downloaded: only piper, head and multi were downloaded here
  R.auto.byDownloaded = await pick({ provider: 'local', wants: { installed: true } });
  expect(['piper', ...PROVS]).toContain(R.auto.byDownloaded.chosen); expect(R.auto.byDownloaded.msg).toMatch(/already downloaded/);
  // an engine that has no pitch control is never offered a pitch claim: a need nobody meets is refused in words, nothing changes
  const keep = await modal.locator('[data-provider][aria-checked="true"]').getAttribute('data-provider');
  R.auto.unmet = await pick({ provider: 'multi', language: 'ko', wants: { visemes: true } });
  expect(R.auto.unmet.msg).toMatch(/No free in-browser voice can do this/);
  expect(R.auto.unmet.msg).toMatch(/no paid engine is tried/i);
  expect(R.auto.unmet.chosen, 'a refusal changes nothing').toBe('multi');
  void keep;
  // by hardware: WebGPU is absent here, so every pick runs on WASM and says so
  const caps = await page.evaluate(async () => (await import('/src/lib/editor/agent/speechRegistry.js')).detectCapabilities());
  R.auto.caps = caps;
  expect(R.auto.byVisemes.msg).toMatch(/runs on WASM/);
  expect(R.auto.byVisemes.msg).toContain(`reports ${caps.deviceMemoryGB} GB`);
  fs.writeFileSync(path.join(OUT, 'results-P.json'), JSON.stringify(R, null, 2));

  // ---- by available memory: a second window on a device that reports 2 GB ---------------------------------------------------------------
  await page.close();
  const lowPage = await ctx.newPage();
  await lowPage.addInitScript(() => Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 2, configurable: true }));
  watchPage(lowPage, note);
  const root2 = await openPersonalizationModal(lowPage, APP, note);
  await goToStep3(lowPage, root2);
  await root2.locator('[data-testid="free-content-toggle"]').click();
  await root2.locator('[data-testid="fc-script"]').fill(LINE);
  await root2.locator('[data-testid="fc-speak-script"]').click();
  const modal2 = lowPage.locator('.speech-modal');
  await modal2.waitFor({ timeout: 30000 });
  await modal2.locator('[data-provider="multi"]').click();
  await modal2.locator('[data-k="language"]').selectOption('ko');
  await modal2.locator('[data-autopick] summary').click();
  await modal2.locator('[data-act="auto-pick"]').click();
  R.auto.lowMemory = await modal2.locator('[data-auto-msg]').textContent();
  note('low memory pick', R.auto.lowMemory);
  expect(R.auto.lowMemory).toMatch(/reports 2 GB of memory, so models over 200 MB are ranked last/);
  await lowPage.screenshot({ path: path.join(OUT, 'low-memory-pick.png') });
  R.auto.lowMemoryEnginePick = await modal2.locator('[data-provider][aria-checked="true"]').getAttribute('data-provider');
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  fs.writeFileSync(path.join(OUT, 'results-P.json'), JSON.stringify(R, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log-P.json'), JSON.stringify(log, null, 2));
  fs.writeFileSync(path.join(OUT, 'network-hosts-P.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  await ctx.close();
});
