// tests/e2e/smart-speech-extra-M-caption-translation.spec.js
//
// Translation / captions v2 through the REAL Personalization Modal (nothing mocked, any paid inference host fails the run):
//   Step 3 Smart Speech (English, Piper) -> Step 4 Captions panel -> "Translate captions to" es / ar / zh (the control that used to hang) ->
//   "Show two languages on screen" -> Approve -> Render -> downloaded MP4 -> frames read with Tesseract + the bilingual sidecar files.
//   APP=http://127.0.0.1:3214 SS_OUT=<evidence dir> SS_PROFILE=<profile dir> SS_LANGDIR=<dir with eng/spa/ara/chi_sim traineddata>
//   node scripts/speech-live/run-locked.mjs c2-gcap npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-M
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, probeFile, volume, run } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3214';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/translation-captions-v2/caption-translation');
const PROFILE = process.env.SS_PROFILE;
const LANGDIR = process.env.SS_LANGDIR;
const LINE = 'Hi Sarah, welcome to Acme Dental. Get a free estimate today. Visit AcmeDental.com to book your visit.';
test.setTimeout(90 * 60 * 1000);

const ocr = (files, lang) => { if (!LANGDIR) return {}; process.env.OCR_LANG = lang; return JSON.parse(run('node', ['scripts/speech-live/ocr-frames.mjs', LANGDIR, ...files])); };

test('M: caption translation (the fixed control), bilingual burn-in, Arabic and Chinese captions, in the exported MP4', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const R = { translate: {}, renders: {} };
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[M]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    viewport: { width: 1500, height: 1000 }, acceptDownloads: true,
    executablePath: process.env.PW_CHROMIUM_PATH, args: ['--no-sandbox', '--disable-gpu'],
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  await disableTours(ctx);
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('m-clean')) { sessionStorage.setItem('m-clean', '1'); localStorage.removeItem('remix.smartSpeech.tm.v1'); const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } }); for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v); } });
  const net = watchNetwork(ctx);
  const page = ctx.pages()[0] || await ctx.newPage();
  watchPage(page, note);
  await warmDevServer(ctx, APP);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);

  // ---- speech (English, Piper) -> Step 4 -------------------------------------------------------------------------------------------
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); ;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 20 * 60 * 1000) throw new Error('speech timeout');
    await page.waitForTimeout(2000);
  }
  await modal.locator('[data-k="allowExtend"]').selectOption('10').catch(() => {});
  for (let a = 0; a < 3; a++) {
    await modal.locator('[data-act="add"]').click();
    if (await modal.waitFor({ state: 'detached', timeout: 4 * 60 * 1000 }).then(() => true).catch(() => false)) break;
  }
  const btn = (re) => root.getByRole('button', { name: re }).first();
  await btn(/^continue/i).click();
  const panel = root.locator('[data-testid="captions-panel"]');
  await panel.scrollIntoViewIfNeeded().catch(() => {});
  await panel.locator('[data-testid="captions-result"]').waitFor({ timeout: 60000 });
  const lineTexts = async () => panel.locator('[data-testid="caption-line-text"]').evaluateAll((els) => els.map((e) => e.value));
  R.enLines = await lineTexts();
  note('English captions', R.enLines);
  // fix the render setup once (format first: changing it later resets approval)
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
  await root.locator('#guided-fps').selectOption('24').catch(() => {});
  await root.locator('#guided-duration').fill(process.env.SS_RENDER_SECONDS || '12').catch(() => {});
  const asp = root.locator('#guided-aspect');
  const square = (await asp.locator('option').allTextContents().catch(() => [])).find((o) => /^1:1$/.test(o.trim()));
  if (square) await asp.selectOption({ label: square }).catch(() => {});

  // ---- the control: Translate captions to <lang> (progress, consent, result, failure state) ---------------------------------------------
  const translateTo = async (code) => {
    await panel.locator('[data-testid="caption-translate-lang"]').selectOption(code);
    const t0 = Date.now(); const phases = new Set(); const texts = new Set(); let asked = null;
    await panel.locator('[data-testid="caption-translate-go"]').click();
    const noteBefore = await panel.locator('[data-testid="caption-translate-note"]').count();
    for (;;) {
      const st = panel.locator('[data-testid="caption-translate-status"]');
      if (await st.isVisible().catch(() => false)) {
        phases.add(await st.getAttribute('data-phase'));
        const yes = panel.locator('[data-testid="caption-translate-confirm"]');
        if (await yes.isVisible().catch(() => false)) { asked = (await st.innerText()).replace(/\s+/g, ' ').slice(0, 220); await page.screenshot({ path: path.join(OUT, `translate-${code}-0-asks-download.png`) }); await yes.click(); }
        const prog = await panel.locator('[data-testid="caption-translate-progress"]').innerText().catch(() => '');
        if (prog) texts.add(prog.replace(/\d+%/, 'N%'));
        const err = await panel.locator('[data-testid="caption-translate-error"]').innerText().catch(() => '');
        if (err) { await page.screenshot({ path: path.join(OUT, `translate-${code}-error.png`) }); throw new Error('translate shows a failure: ' + err); }
      }
      if (await panel.locator('[data-testid="caption-translate-note"]').isVisible().catch(() => false) && (await panel.locator('[data-testid="caption-translate-status"]').count()) === 0) break;
      if (Date.now() - t0 > 14 * 60 * 1000) { await page.screenshot({ path: path.join(OUT, `translate-${code}-timeout.png`) }); throw new Error('translate timeout'); }
      await page.waitForTimeout(700);
    }
    void noteBefore;
    const out = { seconds: (Date.now() - t0) / 1000, phases: [...phases], progressTexts: [...texts].slice(0, 12), asked, note: await panel.locator('[data-testid="caption-translate-note"]').innerText(), lines: await lineTexts() };
    note(`translated ${code}`, out);
    await page.screenshot({ path: path.join(OUT, `translate-${code}-done.png`) });
    return out;
  };
  const approveAndRender = async (name) => {
    await btn(/approve this personalization/i).click();
    const rights = root.locator('[data-testid="guided-rights-confirm"] input');
    await rights.check({ timeout: 60000 }).catch(() => {});
    const dl = page.waitForEvent('download', { timeout: 25 * 60 * 1000 });
    await btn(/render branded video/i).click({ timeout: 60000 });
    const gate = page.getByText('Look at these before rendering');
    if (await gate.waitFor({ timeout: 15000 }).then(() => true).catch(() => false)) {
      await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
      await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
    }
    const mp4 = path.join(OUT, `${name}.mp4`);
    await (await dl).saveAs(mp4);
    const p = probeFile(mp4); const vol = volume(mp4);
    fs.writeFileSync(path.join(OUT, `${name}-ffprobe.json`), JSON.stringify(p.probe, null, 2));
    note('rendered ' + name, { v: `${p.v?.codec_name} ${p.v?.width}x${p.v?.height}`, a: p.a?.codec_name, duration: p.duration, ...vol });
    expect(p.v?.codec_name).toBe('h264'); expect(p.a?.codec_name).toBe('aac'); expect(vol.mean).toBeGreaterThan(-50); expect(vol.max).toBeLessThan(-0.05);
    return { mp4, probe: { v: `${p.v?.codec_name} ${p.v?.width}x${p.v?.height}`, a: p.a?.codec_name, duration: p.duration, ...vol } };
  };
  const frames = async (name, mp4, times, lang) => {
    const files = times.map((t, i) => { const f = path.join(OUT, `${name}-frame-${i}.png`); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.max(0, t)), '-i', mp4, '-frames:v', '1', f]); return f; });
    const text = ocr(files, lang);
    return files.map((f, i) => ({ t: Number(times[i].toFixed(2)), file: path.basename(f), ocr: text[f] }));
  };
  const cueMid = async () => (JSON.parse(await (async () => { const dl = page.waitForEvent('download'); await panel.locator('[data-testid="captions-json"]').click(); const d = await dl; const f = path.join(OUT, 'cues-tmp.json'); await d.saveAs(f); return fs.readFileSync(f, 'utf8'); })()).cues.map((c) => (c.start + c.end) / 2));
  const grab = async (testid, name) => { const dl = page.waitForEvent('download', { timeout: 30000 }); await panel.locator(`[data-testid="${testid}"]`).click(); const d = await dl; const f = path.join(OUT, name); await d.saveAs(f); return f; };

  // ---- 1. Spanish: translate, then both languages on screen ---------------------------------------------------------------------------
  // model states seen by the person: not downloaded (asks first) -> downloading -> failed (a real blocked download) -> Try again -> cancelled -> complete
  R.states = {};
  // the profile keeps models between runs: forget the en-es pair so the person-visible "not downloaded" state is real
  R.states.forgot = await page.evaluate(async () => { let n = 0; localStorage.removeItem('remix.smartSpeech.translateOk:opus-mt'); for (const k of await caches.keys()) { const c = await caches.open(k); for (const q of await c.keys()) if (/opus-mt-en-es/.test(q.url)) { await c.delete(q); n++; } } return n; });
  note('forgot cached en-es entries', R.states.forgot);
  await panel.locator('[data-testid="caption-translate-lang"]').selectOption('es');
  await panel.locator('[data-testid="caption-translate-go"]').click();
  const yes0 = panel.locator('[data-testid="caption-translate-confirm"]');
  await yes0.waitFor({ timeout: 90000 });
  R.states.notDownloaded = (await panel.locator('[data-testid="caption-translate-status"]').innerText()).replace(/\s+/g, ' ');
  await page.screenshot({ path: path.join(OUT, 'state-1-not-downloaded-asks.png') });
  await page.route(/opus-mt-en-es\/resolve/, (r) => r.abort()); // the person said yes, and the download then fails
  await yes0.click();
  await panel.locator('[data-testid="caption-translate-error"]').waitFor({ timeout: 5 * 60000 });
  R.states.failed = await panel.locator('[data-testid="caption-translate-error"]').innerText();
  R.states.failedButton = await panel.locator('[data-testid="caption-translate-go"]').innerText();
  await page.screenshot({ path: path.join(OUT, 'state-2-failed.png') });
  expect(R.states.failed).toMatch(/fail|could not|rejected/i);
  expect(R.states.failedButton).toMatch(/try again/i);
  expect(await lineTexts(), 'a failed translation changes nothing').toEqual(R.enLines);
  await page.unroute(/opus-mt-en-es\/resolve/);
  await page.route(/opus-mt-en-es\/resolve/, async (r) => { await new Promise((x) => setTimeout(x, 9000)); await r.continue().catch(() => {}); });
  await panel.locator('[data-testid="caption-translate-go"]').click();
  await panel.locator('[data-testid="caption-translate-progress"]').waitFor({ timeout: 60000 });
  R.states.running = await panel.locator('[data-testid="caption-translate-progress"]').innerText();
  await page.screenshot({ path: path.join(OUT, 'state-3-running.png') });
  await panel.locator('[data-testid="caption-translate-cancel"]').click();
  await panel.locator('[data-testid="caption-translate-note"]').waitFor({ timeout: 60000 });
  R.states.cancelled = await panel.locator('[data-testid="caption-translate-note"]').innerText();
  expect(R.states.cancelled).toMatch(/cancelled/i);
  expect(await lineTexts(), 'a cancelled translation changes nothing').toEqual(R.enLines);
  await page.unroute(/opus-mt-en-es\/resolve/);
  note('states', R.states);
  R.translate.es = await translateTo('es');
  expect(R.translate.es.phases).toContain('running');
  expect(R.translate.es.lines.join(' ')).toMatch(/Sarah/);
  expect(R.translate.es.lines.join(' ')).toMatch(/Acme\s?Dental/i);
  expect(R.translate.es.lines.join(' ').toLowerCase()).not.toMatch(/\b(welcome|estimate|book)\b/);
  const esNow = R.translate.es.lines;
  // the panel keeps the original: switch back, tick "Show two languages", pick Spanish as the second
  await panel.locator('[data-testid="caption-version"]', { hasText: 'English' }).click();
  expect(await lineTexts()).toEqual(R.enLines);
  const bi = panel.locator('[data-testid="caption-bilingual-on"]');
  await bi.check();
  await page.screenshot({ path: path.join(OUT, 'bilingual-es-panel.png') });
  const mids = await cueMid();
  const biRender = await approveAndRender('bilingual-en-es');
  R.renders.bilingualEnEs = { ...biRender.probe, frames: await frames('bilingual-en-es', biRender.mp4, mids.slice(0, 4), 'eng+spa') };
  note('bilingual frames', R.renders.bilingualEnEs.frames);
  const drawn = R.renders.bilingualEnEs.frames.map((f) => (f.ocr || '')).join(' ').toLowerCase();
  R.renders.bilingualEnEs.hasEnglish = /sarah|acme|estimate|welcome|visit/.test(drawn);
  R.renders.bilingualEnEs.hasSpanish = /bienvenid|presupuesto|gratis|visita|reserva|cita|hola/.test(drawn);
  // sidecars
  const f1 = await grab('captions-srt-bilingual', 'bilingual-en-es.srt'); const f2 = await grab('captions-vtt-bilingual', 'bilingual-en-es.vtt'); const f3 = await grab('captions-ass-bilingual', 'bilingual-en-es.ass');
  R.sidecars = { srt: fs.readFileSync(f1, 'utf8').slice(0, 300), vtt: fs.readFileSync(f2, 'utf8').slice(0, 160), ass: fs.readFileSync(f3, 'utf8').split('\n').filter((l) => /^Dialogue/.test(l)).slice(0, 2) };
  expect(R.sidecars.srt).toMatch(/\d\d:\d\d:\d\d,\d{3} --> [^\n]+\n[^\n]+\n[^\n]+\n/);
  expect(fs.readFileSync(f1, 'utf8')).toContain(esNow[0]);
  expect(R.renders.bilingualEnEs.hasEnglish, 'English words in the exported frames: ' + drawn).toBe(true);
  expect(R.renders.bilingualEnEs.hasSpanish, 'Spanish words in the exported frames: ' + drawn).toBe(true);
  await bi.uncheck();

  // ---- 2. Arabic: right to left, burned in (Arabic alone, and under the English) -----------------------------------------------------------------------------
  R.translate.ar = await translateTo('ar');
  expect(R.translate.ar.lines.join(' ')).toMatch(/[\u0600-\u06FF]/);
  const arLines = R.translate.ar.lines;
  const arMids = await cueMid();
  const arRender = await approveAndRender('captions-ar');
  R.renders.arabic = { ...arRender.probe, frames: await frames('captions-ar', arRender.mp4, arMids.slice(0, 4), 'ara') };
  note('arabic frames', R.renders.arabic.frames);
  R.renders.arabic.arabicLettersRead = R.renders.arabic.frames.map((f) => (f.ocr || '').match(/[\u0600-\u06FF]/g)?.length || 0);

  // ---- 3. Chinese (CJK fonts). A large-model (480 MB M2M100) consent card is declined, never accepted: then the person types the Chinese lines instead. ---------
  await panel.locator('[data-testid="caption-version"]', { hasText: 'English' }).click();
  await panel.locator('[data-testid="caption-translate-lang"]').selectOption('zh');
  await panel.locator('[data-testid="caption-translate-go"]').click();
  const zhOutcome = await Promise.race([
    panel.locator('[data-testid="caption-translate-confirm"]').waitFor({ timeout: 10 * 60000 }).then(() => 'asks'),
    panel.locator('[data-testid="caption-translate-note"]').waitFor({ timeout: 10 * 60000 }).then(() => 'done'),
  ]);
  if (zhOutcome === 'asks') {
    R.translate.zhConsent = (await panel.locator('[data-testid="caption-translate-status"]').innerText()).replace(/\s+/g, ' ');
    await panel.locator('[data-testid="caption-translate-decline"]').click();
    note('zh asks before a large download (declined)', R.translate.zhConsent);
    const zhTyped = ['你好 Sarah 欢迎来到 Acme Dental', '今天免费获取报价', '访问 AcmeDental', '预约您的访问'];
    for (let i = 0; i < zhTyped.length; i++) await panel.getByRole('textbox', { name: `Words of line ${i + 1}` }).fill(zhTyped[i]);
    R.translate.zhTyped = await lineTexts();
    expect(R.translate.zhTyped.join(' ')).toMatch(/[\u4E00-\u9FFF]/);
    R.translate.zhMode = 'typed (large model declined)';
  } else {
    R.translate.zh = { note: await panel.locator('[data-testid="caption-translate-note"]').innerText(), lines: await lineTexts() };
    expect(R.translate.zh.lines.join(' ')).toMatch(/[\u4E00-\u9FFF]/);
    R.translate.zhMode = 'translated on device (opus-mt)';
    await panel.locator('[data-testid="caption-version"]', { hasText: 'English' }).click();
    await panel.locator('[data-testid="caption-bilingual-on"]').check();
    await panel.locator('[data-testid="caption-bilingual-lang"]').selectOption('zh');
  }
  note('zh mode', R.translate.zhMode);
  const zhRender = await approveAndRender('captions-zh');
  R.renders.chinese = { ...zhRender.probe, frames: await frames('captions-zh', zhRender.mp4, (await cueMid()).slice(0, 4), 'chi_sim+eng') };
  R.renders.chinese.cjkRead = R.renders.chinese.frames.map((f) => (f.ocr || '').match(/[\u4E00-\u9FFF]/g)?.length || 0);
  note('zh frames', R.renders.chinese.frames);
  // back to the English line, with Arabic as the second language
  await panel.locator('[data-testid="caption-version"]', { hasText: 'English' }).click();
  if (R.translate.zhMode.startsWith('typed')) for (let i = 0; i < R.enLines.length; i++) await panel.getByRole('textbox', { name: `Words of line ${i + 1}` }).fill(R.enLines[i]);
  await panel.locator('[data-testid="caption-bilingual-on"]').check();
  // Arabic under the English too (RTL as the second line)
  await panel.locator('[data-testid="caption-bilingual-lang"]').selectOption('ar');
  const arBiRender = await approveAndRender('bilingual-en-ar');
  R.renders.bilingualEnAr = { ...arBiRender.probe, frames: await frames('bilingual-en-ar', arBiRender.mp4, (await cueMid()).slice(0, 4), 'ara+eng') };
  R.renders.bilingualEnAr.arabicLettersRead = R.renders.bilingualEnAr.frames.map((f) => (f.ocr || '').match(/[\u0600-\u06FF]/g)?.length || 0);
  R.arLines = arLines;

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ ...R, hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  expect(Math.max(...R.renders.arabic.arabicLettersRead), 'Arabic letters read in the Arabic-only frames').toBeGreaterThan(3);
  expect(Math.max(...R.renders.chinese.cjkRead), 'Chinese characters read in the exported frames').toBeGreaterThan(2);
  await ctx.close();
});
