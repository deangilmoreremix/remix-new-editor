// tests/e2e/smart-speech-extra-M-kokoro-multilingual.spec.js
//
// Non-English Kokoro voices on the free Local provider, through the REAL Smart Speech window (opened from the Personalization Modal), nothing mocked:
//   language dropdown + voice select + voice library (filtered by language, download state and size)
//   -> consent prompt for the 24 MB eSpeak NG phonemizer FIRST (before any phonemizer byte is fetched), then the Kokoro model prompt
//   -> speechRegistry.dispatchSpeech -> localSpeech -> Kokoro runtime -> kokoroPhonemizer.worker.js (eSpeak NG WASM) -> model -> WAV
//   -> preview (audio element) -> Add to timeline -> Personalization Modal step 3/4 -> rendered MP4.
// For Spanish, French and Hindi (SS_LANGS picks others): the dispatch log shows provider/voice/language, ffprobe + level of the MP4, Whisper hears the
// line back in that language, and no paid inference host is contacted. SS_LANGS=ja,zh also runs the Japanese / Mandarin voices of the same Local provider (their own front end and download).
//
// Run:  APP=http://127.0.0.1:3208 SS_LANGS=es,fr,hi SS_LOCKED=1 node scripts/speech-live/run-locked.mjs kokoro-multilingual npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-M-kokoro-multilingual.spec.js
//   (without run-locked.mjs and SS_LOCKED the spec takes the lock itself, like the other extra specs)
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';
import { SAMPLE_LINES } from '../../src/lib/editor/agent/speechSamples.js';
import { JAZH_TEST_LINES } from '../../src/lib/editor/agent/kokoroJaZhVoices.js';
// Japanese / Mandarin: character similarity (1 - CER), punctuation removed, digits as numerals, Chinese normalised to Simplified (same metric as spec N)
const simplify = async (t) => { const { Converter } = await import('opencc-js'); return Converter({ from: 't', to: 'cn' })(t); };
const norm = async (t, l) => (l === 'zh' ? await simplify(t) : t).normalize('NFKC').replace(/\d/g, (d) => '〇一二三四五六七八九'[+d]).toLowerCase().replace(/[\p{P}\p{S}\s\p{M}]+/gu, '');
const cer = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
const charSimilarity = async (a, b, l) => { const x = await norm(a, l), y = await norm(b, l); return 1 - cer(x, y) / Math.max(x.length, y.length, 1); };
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, renderFromStep3, probeFile, volume, whisperFiles, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3208';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/kokoro-multilingual');
// language -> the voice used (first of that language unless set)
const PICKS = { es: 'ef_dora', fr: 'ff_siwis', hi: 'hf_alpha', it: 'if_sara', pt: 'pf_dora', ja: 'jf_alpha', zh: 'zm_yunxi' };
// es/fr/hi/it/pt go through the eSpeak NG phonemizer (24 MB); ja/zh through their own front end (own download); both on the same Kokoro model (93 MB)
const ESPEAK = new Set(['es', 'fr', 'hi', 'it', 'pt']);
const EXTRA_MB = { es: 24, fr: 24, hi: 24, it: 24, pt: 24, ja: 19, zh: 5 };
const LANGS = (process.env.SS_LANGS || 'es,fr,hi').split(',');
test.setTimeout(90 * 60 * 1000);

test('Kokoro multilingual: Spanish, French and Hindi voices from the window to an exported MP4', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  // SS_LOCKED=1: the run-locked.mjs wrapper already holds the machine-wide Chromium lock (it polls every second, so a waiter is not starved)
  const lock = process.env.SS_LOCKED ? (_owner, fn) => fn() : withBrowserLock;
  await lock('kokoro-multilingual', async () => {
    const log = []; const t00 = Date.now();
    const note = (k, v) => { log.push({ ms: Date.now() - t00, k, v }); console.log('[kokoro-ml]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
    const ctx = await newAppContext(browser);
    const net = watchNetwork(ctx);
    // everything the browser asks for, in order, so "the consent came first" is read from the real request log and not assumed
    const events = [];
    ctx.on('request', (r) => { const u = r.url(); if (/espeak-ng/.test(u)) events.push({ ms: Date.now() - t00, kind: 'espeak-request', url: u.slice(0, 140) }); else if (/huggingface\.co.*\.(onnx|bin|json)/.test(u)) events.push({ ms: Date.now() - t00, kind: 'model-request', url: u.slice(0, 140) }); });
    await warmDevServer(ctx, APP);
    const results = []; const failures = [];
    for (const lang of LANGS) {
     try {
      const voice = PICKS[lang];
      const line = ESPEAK.has(lang) ? SAMPLE_LINES[lang] : JAZH_TEST_LINES[lang];
      const page = await ctx.newPage();
      const dialogs = [];
      watchPage(page, note);
      // The one-time download confirms (phonemizer 24 MB, Kokoro model 93 MB) are accepted, in order, with the time each appeared. The optional Whisper-base
      // word-timing download is DECLINED: this shared sandbox kills a page that holds the voice model and the recogniser together (cgroup OOM), and the
      // window supports the decline (timing is then estimated and flagged). So word timing from Whisper is not exercised here.
      page.removeAllListeners('dialog');
      page.on('dialog', (d) => {
        const row = { ms: Date.now() - t00, lang, message: d.message() };
        dialogs.push(row); events.push({ ms: row.ms, kind: 'dialog', message: row.message });
        const decline = /speech recogniser|Whisper/i.test(row.message);
        note(decline ? 'dialog (declined)' : 'dialog (accepted)', row.message.slice(0, 160));
        (decline ? d.dismiss() : d.accept()).catch(() => {});
      });
      const workers = []; page.on('worker', (w) => workers.push(w.url()));
      const root = await openPersonalizationModal(page, APP, note);
      await goToStep3(page, root);
      await root.locator('[data-testid="free-content-toggle"]').click();
      await root.locator('[data-testid="fc-script"]').fill(line);
      await root.locator('[data-testid="fc-speak-script"]').click();
      const modal = page.locator('.speech-modal');
      await modal.waitFor({ timeout: 30000 });

      // ---- 1. the controls: provider -> language dropdown -> voice select ----------------------------------------------------------------
      await modal.locator('[data-provider="local"]').click();
      await expect(modal.locator('[data-provider="local"]')).toHaveAttribute('aria-checked', 'true');
      const langs = await modal.locator('[data-k="language"] option').evaluateAll((o) => o.map((x) => x.value));
      note('language dropdown (Local)', langs);
      expect(langs, 'the dropdown offers the Kokoro languages').toEqual(expect.arrayContaining(['en', 'es', 'fr', 'hi', 'it', 'pt', 'ja', 'zh']));
      await modal.locator('[data-k="language"]').selectOption(lang);
      const voiceIds = await modal.locator('[data-k="voice"] option').evaluateAll((o) => o.map((x) => x.value));
      note('voices for the language', voiceIds);
      expect(voiceIds, `only ${lang} voices are listed`).toContain(voice);
      expect(voiceIds.every((v) => v[0] === voice[0]), `every listed voice speaks ${lang}`).toBe(true);
      await modal.locator('[data-k="voice"]').selectOption(voice);
      await modal.locator('[data-k="text"]').fill(line);

      // ---- 2. the voice library: filtered by language, with download state and size ------------------------------------------------------------
      await modal.locator('[data-act="open-voices"]').click();
      const lib = modal.locator('[data-vlib]');
      await lib.waitFor();
      await lib.locator('[data-vl-f="provider"]').selectOption('local');
      await lib.locator('[data-vl-f="language"]').selectOption(lang);
      const rows = await lib.locator('[data-vl-row]').evaluateAll((r) => r.map((x) => ({ key: x.getAttribute('data-vl-row'), text: x.innerText.replace(/\s+/g, ' ').trim() })));
      note('library rows', rows);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.key.startsWith('local:') && r.key.split(':')[1][0] === voice[0]), 'library filter shows only that language').toBe(true);
      const mine = rows.find((r) => r.key === `local:${voice}`);
      expect(mine.text, 'the row shows the download size: model plus the text front end').toContain(`${93 + EXTRA_MB[lang]} MB`);
      expect(mine.text).toMatch(/Needs download|Downloaded/);
      await page.screenshot({ path: path.join(OUT, `${lang}-library.png`) });
      const useBtn = lib.locator(`[data-vl-row="local:${voice}"] [data-vl-act="use"]`);
      note('use button', await page.evaluate((v) => { const b = document.querySelector(`[data-vl-row="local:${v}"] [data-vl-act="use"]`); return b ? { disabled: b.disabled, box: b.getBoundingClientRect().toJSON(), rows: document.querySelectorAll('[data-vl-row]').length } : null; }, voice).catch((e) => String(e)));
      await useBtn.click({ timeout: 30000 }).catch(async (e) => { await page.screenshot({ path: path.join(OUT, `${lang}-use-fail.png`) }).catch(() => {}); throw e; });
      if (await modal.locator('[data-act="back"]').count()) await modal.locator('[data-act="back"]').click();
      await expect(modal.locator('[data-k="voice"]')).toHaveValue(voice);
      await expect(modal.locator('[data-k="language"]')).toHaveValue(lang);
      await modal.locator('[data-k="text"]').fill(line);

      // ---- 3. generate: consent prompt first, then worker, then audio -----------------------------------------------------------------------------
      const beforeLog = await page.evaluate(() => window.__smartSpeechDispatchLog.length);
      await modal.locator('audio.speech-modal__audio').evaluate((el) => { el.removeAttribute('src'); el.hidden = true; }).catch(() => {});
      const t0 = Date.now();
      await modal.locator('[data-act="preview"]').click();
      for (;;) {
        if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
        const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
        if (errs.length) { await page.screenshot({ path: path.join(OUT, `${lang}-error.png`) }); throw new Error(`${lang}: Smart Speech reported: ${errs.join(' | ')}`); }
        if (Date.now() - t0 > 12 * 60 * 1000) throw new Error(`${lang}: generation did not finish in 12 min`);
        await page.waitForTimeout(1500);
      }
      const genSeconds = (Date.now() - t0) / 1000;
      const dispatched = await page.evaluate((n) => window.__smartSpeechDispatchLog.slice(n), beforeLog);
      note('dispatch log', dispatched);
      expect(dispatched.at(-1), 'the registry dispatched exactly what the controls showed').toMatchObject({ provider: 'local', voice, language: lang });
      expect(workers.some((u) => (ESPEAK.has(lang) ? /kokoroPhonemizer\.worker/ : /kokoroJaZh\.worker/).test(u)), `the text front end worker started. Workers: ${workers}`).toBe(true);
      const wav = path.join(OUT, `${lang}-${voice}-preview.wav`);
      const b64 = await modal.locator('audio.speech-modal__audio').evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
      fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
      const pv = probeFile(wav); const vol = volume(wav);
      expect(pv.duration, 'preview has real duration').toBeGreaterThan(1);
      expect(vol.mean, 'preview is audible').toBeGreaterThan(-50);
      expect(await modal.locator('[data-model-status]').getAttribute('data-model-status'), 'after real audio the model is shown as downloaded').toBe('downloaded');
      await page.screenshot({ path: path.join(OUT, `${lang}-preview.png`) });

      // ---- 4. add to the timeline, render the MP4 --------------------------------------------------------------------------------------------------
      await modal.locator('[data-act="add"]').click();
      await modal.waitFor({ state: 'detached', timeout: 10 * 60 * 1000 }).catch(() => {});
      const r = await renderFromStep3(page, root, path.join(OUT, `${lang}-${voice}.mp4`), note, OUT);
      await r.approveAndRender();
      const mp4 = path.join(OUT, `${lang}-${voice}.mp4`);
      const probe = probeFile(mp4);
      fs.writeFileSync(path.join(OUT, `${lang}-${voice}-ffprobe.json`), JSON.stringify(probe.probe, null, 2));
      const mvol = volume(mp4);
      expect(probe.v?.codec_name).toBeTruthy(); expect(probe.a?.codec_name).toBeTruthy();
      expect(mvol.mean, 'MP4 audio is not silent').toBeGreaterThan(-50);
      expect(mvol.max, 'MP4 audio does not clip').toBeLessThan(-0.05);
      const heard = whisperFiles(OUT, `kml-${lang}`, [{ id: voice, file: mp4, text: line, lang }])[0];
      if (!ESPEAK.has(lang)) heard.similarity = +(await charSimilarity(heard.heard, line, lang)).toFixed(3);
      note('whisper on the MP4', heard);
      expect(heard.similarity, `Whisper (${lang}) hears the line back in the exported MP4: "${heard.heard}"`).toBeGreaterThanOrEqual(0.7);
      results.push({ lang, voice, line, genSeconds, preview: { duration: pv.duration, ...vol }, mp4: { video: `${probe.v.codec_name} ${probe.v.width}x${probe.v.height}`, audio: probe.a.codec_name, duration: probe.duration, ...mvol }, whisper: heard, dispatched, dialogs: dialogs.map((d) => d.message), workers });
      await page.close();
      fs.writeFileSync(path.join(OUT, `result-${lang}.json`), JSON.stringify(results.at(-1), null, 2));
     } catch (e) {
      // a page the shared sandbox kills (out of memory) must not hide the languages that did pass: record it and go on
      failures.push({ lang, error: String(e?.message || e).slice(0, 600) });
      note('LANGUAGE FAILED', failures.at(-1));
      for (const pg of ctx.pages()) await pg.close().catch(() => {});
     }
    }

    // ---- consent first: the 24 MB prompt came before any phonemizer byte, and before the model prompt -----------------------------------------------
    let first; let firstData; let modelPrompt;
    if (results.length) {
      first = events.find((e) => e.kind === 'dialog');
      firstData = events.find((e) => e.kind === 'espeak-request');
      note('events', events.slice(0, 12));
      const firstLang = results[0].lang;
      expect(first?.message, 'the first prompt is the text front end download, with its size').toMatch(new RegExp(`${EXTRA_MB[firstLang]} MB`));
      if (ESPEAK.has(firstLang)) {
        expect(first.message).toMatch(/phonemizer/i);
        expect(firstData, 'the phonemizer data was fetched').toBeTruthy();
        expect(firstData.ms, 'no phonemizer byte was requested before the person agreed').toBeGreaterThan(first.ms);
        expect(events.filter((e) => e.kind === 'dialog' && /phonemizer/i.test(e.message)).length, 'asked once: later languages reuse the stored data').toBe(1);
      }
      modelPrompt = events.find((e) => e.kind === 'dialog' && /93 MB/.test(e.message));
      expect(modelPrompt, 'the Kokoro model prompt follows').toBeTruthy();
      expect(modelPrompt.ms).toBeGreaterThan(first.ms);
    }

    // ---- no paid host --------------------------------------------------------------------------------------------------------------------------------
    const hosts = [...net.seen].sort();
    expect(net.paid, `paid inference hosts contacted: ${net.paid}`).toEqual([]);
    expect(hosts.filter((h) => /openai|minimax|elevenlabs|^api\.muapi|beam\.cloud/i.test(h)), 'no paid voice host').toEqual([]);
    fs.writeFileSync(path.join(OUT, `results-${LANGS.join('-')}.json`), JSON.stringify({ at: new Date().toISOString(), app: APP, failures, results, consent: results.length ? { firstPrompt: first, firstPhonemizerRequestMs: firstData?.ms ?? null, modelPrompt } : null, hosts, paid: net.paid }, null, 2));
    fs.writeFileSync(path.join(OUT, `run-log-${LANGS.join('-')}.json`), JSON.stringify(log, null, 2));
    await ctx.close();
    expect(failures, `languages that failed: ${JSON.stringify(failures)}`).toEqual([]);
  });
});
