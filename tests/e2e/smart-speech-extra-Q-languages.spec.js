// tests/e2e/smart-speech-extra-Q-languages.spec.js
//
// LANG rows through the REAL window to an MP4, one language per test, many languages per run. Nothing mocked.
//   Personalization Modal step 3 -> Smart Speech window (engine, language, voice from lang-plan.json) -> Preview (the window's own quality
//   check is read) -> Add -> step 4 Captions panel (the lines are read) -> Approve -> Render -> downloaded MP4 ->
//     ffprobe (h264 + aac), ffmpeg level check, Whisper with the language FORCED to the target, and Tesseract on frames at the caption cues
//     (the caption text drawn in the video in that script).
// SS_ROWS="French,German" picks rows (default: every row in lang-plan.json) · APP=http://127.0.0.1:3222 · SS_LANGDIR=<dir of *.traineddata>
//   node scripts/speech-live/run-locked.mjs w3-lang npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-Q
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, volume, whisperFiles, warmDevServer, run, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3222';
const BASE = path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-languages-library');
const OUT = process.env.SS_OUT || path.join(BASE, 'languages');
const LANGDIR = process.env.SS_LANGDIR || '/tmp/ss-managed/w3-tess';
const PLAN = JSON.parse(fs.readFileSync(path.join(BASE, 'lang-plan.json'), 'utf8'));
const ROWS = (process.env.SS_ROWS ? process.env.SS_ROWS.split(',') : Object.keys(PLAN.rows));
const SECONDS = process.env.SS_RENDER_SECONDS || '8';
const TESS = { en: 'eng', es: 'spa', fr: 'fra', de: 'deu', it: 'ita', pt: 'por', nl: 'nld', sv: 'swe', da: 'dan', fi: 'fin', pl: 'pol', uk: 'ukr', ru: 'rus', ro: 'ron', hu: 'hun', bg: 'bul', cs: 'ces', sk: 'slk', hr: 'hrv', sl: 'slv', et: 'est', lv: 'lav', lt: 'lit', el: 'ell', ja: 'jpn', ko: 'kor', hi: 'hin', id: 'ind', vi: 'vie', ar: 'ara', tr: 'tur', zh: 'chi_sim', ca: 'cat', is: 'isl', no: 'nor', sr: 'srp', ne: 'nep' };
test.setTimeout(40 * 60 * 1000);

const norm = (s) => String(s).toLowerCase().replace(/ı/g, 'i').normalize('NFKD').replace(/[\p{P}\p{S}\s\p{M}]+/gu, '');
const lev = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
const sim = (heard, ...refs) => Math.max(...refs.map((r) => { const x = norm(heard), y = norm(r); return !x.length && !y.length ? 1 : 1 - lev(x, y) / Math.max(x.length, y.length); }));
/** Share of the expected letters (as a set) that the OCR found. Letters, not words: OCR of non-Latin scripts misreads words but still finds most letters. */
const recall = (ocr, expected) => { const want = [...new Set(norm(expected))]; const got = new Set(norm(ocr)); return want.length ? want.filter((c) => got.has(c)).length / want.length : 0; };
// Whisper writes Serbian in Latin letters; the line is Cyrillic. Both are the same language, so compare in Latin.
const SR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'c', џ: 'dz', ш: 's' };
const latinSr = (t) => String(t).toLowerCase().replace(/[а-џ]/g, (c) => SR[c] ?? c).replace(/dj/g, 'd').replace(/dz/g, 'd');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

let shared = null;
const sharedCtx = async (browser) => { if (!shared) { const ctx = await newAppContext(browser); shared = { ctx, net: watchNetwork(ctx) }; await warmDevServer(ctx, APP); } return shared; };

for (const rowName of ROWS) {
  const item = PLAN.rows[rowName];
  test(`Q ${rowName}: ${item?.provider} ${item?.voice} -> window -> captions -> MP4`, async ({ browser }) => {
    expect(item, `${rowName} is in lang-plan.json`).toBeTruthy();
    const { ctx, net } = await sharedCtx(browser);
    const dir = path.join(OUT, slug(rowName)); fs.mkdirSync(dir, { recursive: true });
    const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[Q ${rowName}]`, k, typeof v === 'string' ? v.slice(0, 200) : JSON.stringify(v)?.slice(0, 260) ?? ''); };
    const page = await ctx.newPage();
    watchPage(page, note);
    try {
      const root = await openPersonalizationModal(page, APP, note);
      await goToStep3(page, root);
      await root.locator('[data-testid="free-content-toggle"]').click();
      await root.locator('[data-testid="fc-script"]').fill(item.text);
      await root.locator('[data-testid="fc-speak-script"]').click();
      const modal = page.locator('.speech-modal');
      await modal.waitFor({ timeout: 30000 });
      const audio = modal.locator('audio.speech-modal__audio');
      // engine, language, voice
      await modal.locator(`[data-provider="${item.provider}"]`).click();
      await expect(modal.locator(`[data-provider="${item.provider}"]`)).toHaveAttribute('aria-checked', 'true');
      if (await modal.locator('[data-k="language"]').count()) await modal.locator('[data-k="language"]').selectOption(item.code);
      const offered = await modal.locator('[data-k="voice"] option').evaluateAll((os) => os.map((o) => o.value));
      expect(offered, `the window offers ${item.voice} for ${item.code}`).toContain(item.voice);
      await modal.locator('[data-k="voice"]').selectOption(item.voice);
      await modal.locator('[data-k="text"]').fill(item.text);
      await page.screenshot({ path: path.join(dir, '01-window.png') });
      const g0 = await page.evaluate(() => window.__smartSpeechDispatchLog.length);
      await modal.locator('[data-act="preview"]').click();
      const t0 = Date.now();
      for (;;) {
        if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
        const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
        if (errs.length) { await page.screenshot({ path: path.join(dir, 'error.png') }); throw new Error('window reported: ' + errs.join(' | ')); }
        if (Date.now() - t0 > 12 * 60 * 1000) throw new Error('speech not finished in 12 min');
        await page.waitForTimeout(1500);
      }
      const genSec = (Date.now() - t0) / 1000;
      const calls = (await page.evaluate(() => window.__smartSpeechDispatchLog.map((x) => ({ ...x })))).slice(g0);
      expect(calls[calls.length - 1], 'the window dispatched the planned engine, voice and language').toMatchObject({ provider: item.provider, voice: item.voice });
      const qa = await modal.locator('[data-qa] [data-qa-id]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-qa-id'), cls: e.className, text: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 140) }))).catch(() => []);
      const paid = await modal.locator('[data-qa-paid]').getAttribute('data-status').catch(() => null);
      note('window quality check', { qa, paid });
      const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
      fs.writeFileSync(path.join(dir, 'preview.wav'), Buffer.from(b64, 'base64'));
      const pp = probeFile(path.join(dir, 'preview.wav'));
      expect(pp.duration).toBeGreaterThan(1);
      await page.screenshot({ path: path.join(dir, '02-after-preview.png') });
      await modal.locator('[data-k="allowExtend"]').selectOption('10').catch(() => {});
      for (let a = 0; a < 3; a++) {
        await modal.locator('[data-act="add"]').click();
        if (await modal.waitFor({ state: 'detached', timeout: 4 * 60 * 1000 }).then(() => true).catch(() => false)) break;
      }
      // step 4: captions from the narration
      const btn = (re) => root.getByRole('button', { name: re }).first();
      await btn(/^continue/i).click();
      const panel = root.locator('[data-testid="captions-panel"]');
      await panel.scrollIntoViewIfNeeded().catch(() => {});
      await panel.locator('[data-testid="captions-result"]').waitFor({ timeout: 90000 });
      const lines = await panel.locator('[data-testid="caption-line-text"]').evaluateAll((els) => els.map((e) => e.value));
      note('caption lines', lines);
      expect(lines.join(' ').trim().length, 'the Captions panel has the narration').toBeGreaterThan(5);
      await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
      await root.locator('#guided-fps').selectOption('24').catch(() => {});
      await root.locator('#guided-duration').fill(SECONDS).catch(() => {});
      const asp = root.locator('#guided-aspect');
      const square = (await asp.locator('option').allTextContents().catch(() => [])).find((o) => /^1:1$/.test(o.trim()));
      if (square) await asp.selectOption({ label: square }).catch(() => {});
      const cuesDl = page.waitForEvent('download', { timeout: 30000 });
      await panel.locator('[data-testid="captions-json"]').click();
      const cf = path.join(dir, 'cues.json'); await (await cuesDl).saveAs(cf);
      const cues = JSON.parse(fs.readFileSync(cf, 'utf8')).cues;
      await btn(/approve this personalization/i).click();
      await root.locator('[data-testid="guided-rights-confirm"] input').check({ timeout: 60000 }).catch(() => {});
      const dl = page.waitForEvent('download', { timeout: 25 * 60 * 1000 });
      await btn(/render branded video/i).click({ timeout: 60000 });
      const gate = page.getByText('Look at these before rendering');
      if (await gate.waitFor({ timeout: 15000 }).then(() => true).catch(() => false)) {
        await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
        await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
      }
      const mp4 = path.join(dir, 'export.mp4');
      await (await dl).saveAs(mp4);
      const pr = probeFile(mp4); const vol = volume(mp4);
      fs.writeFileSync(path.join(dir, 'export-ffprobe.json'), JSON.stringify(pr.probe, null, 2));
      expect(pr.v?.codec_name).toBe('h264'); expect(pr.a?.codec_name).toBe('aac');
      expect(vol.mean, 'audible').toBeGreaterThan(-50); expect(vol.max, 'not clipped').toBeLessThan(-0.05);
      // Whisper, language forced
      const h = whisperFiles(dir, `q-${slug(rowName)}`, [{ id: item.code, file: mp4, text: item.text, lang: item.code }])[0];
      const wsim = item.code === 'sr' ? +sim(latinSr(h.heard), latinSr(item.text)).toFixed(2) : +sim(h.heard, item.text, item.spoken || item.text).toFixed(2);
      // OCR of the caption frames
      const mids = cues.slice(0, 3).map((c) => (c.start + c.end) / 2);
      const files = mids.map((t, i) => { const f = path.join(dir, `frame-${i}.png`); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.max(0, t)), '-i', mp4, '-frames:v', '1', f]); return f; });
      let ocrText = {};
      if (TESS[item.code] && fs.existsSync(path.join(LANGDIR, `${TESS[item.code]}.traineddata`))) { process.env.OCR_LANG = TESS[item.code]; ocrText = Object.fromEntries(JSON.parse(run('node', ['scripts/speech-live/ocr-frames.mjs', LANGDIR, path.join(dir, 'ocr.json'), ...files])).map((r) => [r.file, r.text])); }
      const ocrAll = Object.values(ocrText).join(' ');
      const letters = recall(ocrAll, lines.join(' '));
      const row = {
        row: rowName, language: item.code, provider: item.provider, voice: item.voice, text: item.text, dispatched: calls.slice(-1)[0], generatedSec: genSec, previewDurationSec: pp.duration,
        windowQualityCheck: { items: qa, paidCheck: paid }, captionLines: lines, cueCount: cues.length,
        mp4: { video: `${pr.v.codec_name} ${pr.v.width}x${pr.v.height}`, audio: pr.a.codec_name, duration: pr.duration, meanDb: vol.mean, maxDb: vol.max },
        whisper: { heard: h.heard, similarity: wsim, matrixSimilarity: item.matrixSimilarity ?? null }, ocr: { lang: TESS[item.code], frames: Object.fromEntries(Object.entries(ocrText).map(([k, v]) => [path.basename(k), v])), letterRecall: +letters.toFixed(2) },
      };
      fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(row, null, 2));
      fs.writeFileSync(path.join(OUT, `results-Q-${slug(rowName)}.json`), JSON.stringify(row, null, 2));
      note('result', { whisper: wsim, ocrRecall: row.ocr.letterRecall, mp4: row.mp4 });
      expect(wsim, `${rowName}: Whisper (language forced) hears the exported MP4`).toBeGreaterThanOrEqual(0.7);
      expect(row.ocr.letterRecall, `${rowName}: the caption text is drawn in the video (OCR letter recall)`).toBeGreaterThanOrEqual(0.5);
      expectNoPaid(net);
    } finally {
      fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
      await page.close().catch(() => {});
    }
  });
}
