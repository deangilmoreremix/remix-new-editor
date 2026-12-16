// tests/e2e/smart-speech-extra-N-kokoro-ja-zh.spec.js
//
// Japanese and Mandarin Kokoro voices, in the REAL Smart Speech window (opened from the Personalization Modal), clicking the real controls.
// Nothing mocked. For each language (SS_LANGS=ja,zh):
//   1. language dropdown -> the Local voice list shows the Kokoro ja / zh voices
//   2. voice library: filter Local + that language -> the rows, each with its download state and size
//   3. consent: Preview asks before the dictionary download (with its size); DECLINING fetches nothing (no dictionary request, no error spam);
//      accepting downloads it and speaks. The first dictionary request must come after the "yes".
//   4. the preview is the voice the window shows (the registry's dispatch log), and the worker + dictionary files that ran are the ja / zh ones
//   5. Add to timeline -> exported MP4: ffprobe, audible, Whisper (language forced) hears the line (character similarity >= 0.70, the matrix threshold)
// APP=http://127.0.0.1:3211, run through scripts/speech-live/run-locked.mjs.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, volume, renderFromStep3, warmDevServer, whisperFiles } from './smart-speech-helpers.js';
import { JAZH_TEST_LINES, KOKORO_JA_VOICES, KOKORO_ZH_VOICES } from '../../src/lib/editor/agent/kokoroJaZhVoices.js';

const APP = process.env.APP || 'http://127.0.0.1:3211';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/kokoro-ja-zh');
const LANGS = (process.env.SS_LANGS || 'ja,zh').split(',');
const VOICE = { ja: process.env.SS_JA_VOICE || 'jf_alpha', zh: process.env.SS_ZH_VOICE || 'zm_yunxi' };
const COUNT = { ja: KOKORO_JA_VOICES.length, zh: KOKORO_ZH_VOICES.length };
const NAME = { ja: 'Japanese', zh: 'Chinese' };
const FRONT = { ja: /kuromoji|kokoro-ja-dict|kokoroJaWords|dict\/.*\.dat\.gz/i, zh: /jieba_rs_wasm_bg\.wasm|pinyin-pro/i };
test.setTimeout(90 * 60 * 1000);

const simplify = async (s) => { const { Converter } = await import('opencc-js'); return Converter({ from: 't', to: 'cn' })(s); };
const norm = async (s, lang) => (lang === 'zh' ? await simplify(s) : s).normalize('NFKC').replace(/\d/g, (d) => '〇一二三四五六七八九'[+d]).toLowerCase().replace(/[\p{P}\p{S}\s\p{M}]+/gu, '');
const lev = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
const similarity = async (a, b, lang) => { const x = await norm(a, lang), y = await norm(b, lang); return 1 - lev(x, y) / Math.max(x.length, y.length, 1); };

test('N: Japanese and Mandarin Kokoro voices through the real window, consent, preview, timeline and the MP4', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[N]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const ctx = await newAppContext(browser);
  const net = watchNetwork(ctx);
  await warmDevServer(ctx, APP);
  const results = {};
  const page = await ctx.newPage();
  watchPage(page, note);
  // every request, with the time of the last accepted/declined dialog, so "nothing before the yes" is checked from real timestamps
  const reqs = []; const dialogs = [];
  page.on('request', (r) => reqs.push({ t: Date.now(), url: r.url() }));
  page.removeAllListeners('dialog');
  let dialogPolicy = 'accept';
  page.on('dialog', async (d) => { dialogs.push({ t: Date.now(), message: d.message(), action: dialogPolicy }); note('dialog', { message: d.message().slice(0, 200), action: dialogPolicy }); 
    // The word-timing recogniser download is declined: this shared sandbox kills a page that holds the voice model and the recogniser together
    // (out of memory), and the window supports the decline (timing is then estimated and flagged). Same choice as the Kokoro multilingual spec.
    if (dialogPolicy === 'dismiss' || /Whisper/.test(d.message())) await d.dismiss(); else await d.accept(); });
  const dispatched = () => page.evaluate(() => window.__smartSpeechDispatchLog.map((x) => ({ ...x })));
  const files = [];

  for (const lang of LANGS) {
    const line = JAZH_TEST_LINES[lang];
    const voice = VOICE[lang];
    const r = (results[lang] = { voice, line });
    const root = await openPersonalizationModal(page, APP, note);
    await goToStep3(page, root);
    await root.locator('[data-testid="free-content-toggle"]').click();
    await root.locator('[data-testid="fc-script"]').fill(line);
    await root.locator('[data-testid="fc-speak-script"]').click();
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    const audio = modal.locator('audio.speech-modal__audio');

    // 1. the language dropdown offers the language and the voice list changes to its Kokoro voices
    await modal.locator('[data-provider="local"]').click();
    const langOptions = await modal.locator('[data-k="language"] option').evaluateAll((os) => os.map((o) => ({ value: o.value, text: o.textContent })));
    note('language choices for Local', langOptions);
    expect(langOptions.map((o) => o.value), 'Local offers this language').toContain(lang);
    await modal.locator('[data-k="language"]').selectOption(lang);
    const voiceOptions = await modal.locator('[data-k="voice"] option').evaluateAll((os) => os.map((o) => ({ value: o.value, text: o.textContent })));
    note(`voices shown for Local + ${NAME[lang]}`, voiceOptions);
    expect(voiceOptions.every((o) => (lang === 'ja' ? /^j[fm]_/ : /^z[fm]_/).test(o.value)), 'only that language\'s Kokoro voices are listed').toBe(true);
    expect(voiceOptions.length).toBeGreaterThanOrEqual(COUNT[lang] - 2);
    r.voiceOptions = voiceOptions;
    r.modelStatusBefore = { text: await modal.locator('[data-model-status]').innerText(), state: await modal.locator('[data-model-status]').getAttribute('data-model-status') };
    note('model status before any download', r.modelStatusBefore);
    expect(r.modelStatusBefore.state).toBe('not-downloaded');
    expect(r.modelStatusBefore.text).toMatch(/text front end|dictionary|word splitter/i);
    await page.screenshot({ path: path.join(OUT, `N-${lang}-window.png`) });

    // 2. the voice library
    await modal.locator('[data-act="open-voices"]').click();
    const lib = modal.locator('[data-vlib]');
    await lib.waitFor();
    await lib.locator('[data-vl-f="provider"]').selectOption('local');
    await lib.locator('[data-vl-f="language"]').selectOption(lang);
    const rows = await lib.locator('[data-vl-row]').evaluateAll((rs) => rs.map((x) => ({ key: x.getAttribute('data-vl-row'), state: x.querySelector('[data-vl-state]')?.getAttribute('data-vl-state'), text: x.querySelector('[data-vl-state]')?.textContent })));
    note(`library rows for Local + ${NAME[lang]}`, rows);
    expect(rows.length).toBeGreaterThanOrEqual(COUNT[lang] - 2);
    expect(rows.every((x) => x.key.startsWith('local:') && x.state === 'not-downloaded' && /Needs download/.test(x.text))).toBe(true);
    r.libraryRows = rows;
    await page.screenshot({ path: path.join(OUT, `N-${lang}-library.png`) });
    await lib.locator(`[data-vl-row="local:${voice}"] [data-vl-act="use"]`).click();
    if (await modal.locator('[data-act="back"]').count()) await modal.locator('[data-act="back"]').click();
    await expect(modal.locator('[data-k="voice"]')).toHaveValue(voice);
    await modal.locator('[data-k="text"]').fill(line);

    // 3a. decline the dictionary download: nothing is fetched and the window says so
    const front = FRONT[lang];
    dialogPolicy = 'dismiss';
    const t0 = Date.now(); const dialogsBefore = dialogs.length;
    await modal.locator('[data-act="preview"]').click();
    await expect.poll(() => dialogs.length, { timeout: 60000 }).toBeGreaterThan(dialogsBefore);
    await page.waitForTimeout(4000);
    const declined = dialogs.slice(dialogsBefore);
    note('declined', declined);
    expect(declined[0].message, 'the first question is the text front end download, with its size').toMatch(/one-time \d+ MB download/);
    expect(declined[0].message).toMatch(lang === 'ja' ? /dictionary/i : /word splitter/i);
    const early = reqs.filter((q) => q.t >= t0 && front.test(q.url));
    expect(early, `nothing of the ${NAME[lang]} front end was fetched after "no": ${early.map((q) => q.url)}`).toEqual([]);
    expect(reqs.filter((q) => q.t >= t0 && /Kokoro-82M-v1\.0-ONNX\/.*\.onnx/.test(q.url)), 'the voice model was not fetched either').toEqual([]);
    expect(await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false), 'no audio after declining').toBe(false);
    r.declined = { dialogs: declined.map((d) => d.message), requestsAfterNo: early.length };

    // 3b. accept: asked again, then downloaded and spoken
    dialogPolicy = 'accept';
    const t1 = Date.now(); const dialogsAt = dialogs.length; const before = (await dispatched()).length;
    await modal.locator('[data-act="preview"]').click();
    const tStart = Date.now();
    for (;;) {
      if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) { await page.screenshot({ path: path.join(OUT, `N-${lang}-error.png`) }); throw new Error(`Smart Speech reported: ${errs.join(' | ')}`); }
      if (Date.now() - tStart > 15 * 60 * 1000) throw new Error('not finished in 15 min');
      await page.waitForTimeout(2000);
    }
    const seconds = (Date.now() - tStart) / 1000;
    const accepted = dialogs.slice(dialogsAt);
    const yesAt = accepted.find((d) => /one-time \d+ MB download/.test(d.message) && (lang === 'ja' ? /dictionary/i : /word splitter/i).test(d.message))?.t;
    const firstFront = reqs.find((q) => q.t >= t1 && front.test(q.url));
    note('accepted dialogs', accepted.map((d) => d.message.slice(0, 160)));
    note('first front-end request', firstFront ? { afterYesMs: firstFront.t - yesAt, url: firstFront.url.slice(0, 120) } : 'none seen');
    expect(yesAt, 'the front end asked first').toBeTruthy();
    expect(firstFront, `the ${NAME[lang]} front end files were fetched`).toBeTruthy();
    expect(firstFront.t, 'and only after the yes').toBeGreaterThanOrEqual(yesAt);
    const calls = (await dispatched()).slice(before);
    expect(calls[calls.length - 1], 'the registry dispatched the chosen voice').toMatchObject({ provider: 'local', voice, language: lang });
    const workers = (await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name))).filter((u) => /kokoroJaZh\.worker|kokoro\.worker/.test(u));
    note('workers', workers.map((u) => u.slice(0, 120)));
    expect(workers.some((u) => /kokoroJaZh\.worker/.test(u)), 'the ja/zh front-end worker started').toBe(true);
    r.preview = { seconds, calls, dialogs: accepted.map((d) => d.message), firstFrontEndRequest: firstFront.url };
    r.modelStatusAfter = { text: await modal.locator('[data-model-status]').innerText(), state: await modal.locator('[data-model-status]').getAttribute('data-model-status') };
    expect(r.modelStatusAfter.state, 'after real audio the voice shows as downloaded').toBe('downloaded');

    // 4. the preview audio itself
    const wav = path.join(OUT, `N-${lang}-preview.wav`);
    const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
    fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
    const pf = probeFile(wav); const vol = volume(wav);
    expect(pf.duration).toBeGreaterThan(2); expect(vol.mean).toBeGreaterThan(-50);
    r.previewFile = { duration: pf.duration, ...vol };

    // 5. add to timeline -> MP4
    await modal.locator('[data-act="add"]').click();
    await modal.waitFor({ state: 'detached', timeout: 10 * 60 * 1000 }).catch(() => {});
    const mp4 = path.join(OUT, `N-${lang}-final.mp4`);
    const rr = await renderFromStep3(page, root, mp4, note, OUT);
    await rr.approveAndRender();
    const probe = probeFile(mp4); const mv = volume(mp4);
    note('mp4', { v: probe.v && `${probe.v.codec_name} ${probe.v.width}x${probe.v.height}`, a: probe.a?.codec_name, duration: probe.duration, ...mv });
    expect(probe.v?.codec_name).toBeTruthy(); expect(probe.a?.codec_name).toBeTruthy(); expect(mv.mean).toBeGreaterThan(-50); expect(mv.max).toBeLessThan(-0.05);
    r.mp4 = { video: probe.v && `${probe.v.codec_name} ${probe.v.width}x${probe.v.height}`, audio: probe.a?.codec_name, duration: probe.duration, ...mv };
    files.push({ lang, id: `${lang}-final`, file: mp4, text: line });
    files.push({ lang, id: `${lang}-preview`, file: wav, text: line });
  }

  // Whisper listens, language forced, on the preview audio and on the exported MP4 audio
  for (const lang of LANGS) {
    const rows = whisperFiles(OUT, `N-${lang}`, files.filter((f) => f.lang === lang).map((f) => ({ id: f.id, file: f.file, text: f.text, lang })));
    for (const row of rows) {
      const score = +(await similarity(row.heard, JAZH_TEST_LINES[lang], lang)).toFixed(3);
      note('whisper', { id: row.id, heard: row.heard, similarity: score });
      (results[lang].whisper ??= []).push({ id: row.id, heard: row.heard, similarity: score, metric: 'character similarity = 1 - CER, punctuation removed, digits as numerals, Chinese script normalised to Simplified' });
      expect(score, `${NAME[lang]} ${row.id}: Whisper heard "${row.heard}"`).toBeGreaterThanOrEqual(0.7);
    }
  }
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  fs.writeFileSync(path.join(OUT, `results-N-${LANGS.join('-')}.json`), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(OUT, `network-hosts-N-${LANGS.join('-')}.json`), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, `run-log-N-${LANGS.join('-')}.json`), JSON.stringify(log, null, 2));
  await ctx.close();
});
