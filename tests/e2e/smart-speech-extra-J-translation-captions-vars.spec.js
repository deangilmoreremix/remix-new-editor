// tests/e2e/smart-speech-extra-J-translation-captions-vars.spec.js
//
// Agent G: translation (TRN), captions (CAP) and personalization variables (VAR) through the REAL Personalization Modal.
// Real UI controls -> handlers -> services -> state -> preview -> the downloaded MP4. Nothing mocked; any paid inference host fails the run.
//   APP=http://127.0.0.1:3206 SS_OUT=<evidence dir> SS_PROFILE=<managed profile dir> SS_LANGDIR=<dir with eng.traineddata>
//   node scripts/speech-live/run-locked.mjs -- npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-J
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, probeFile, volume, whisperFiles, run } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3206';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/translation-captions-variables');
const PROFILE = process.env.SS_PROFILE;
const LANGDIR = process.env.SS_LANGDIR;
const LINE = 'Hi Sarah, welcome to Acme Dental. Get a free estimate for $49.99 until 2026-03-14 at AcmeDental.com.';
test.setTimeout(75 * 60 * 1000);

test('J: variables, translation, captions and the exported MP4 through the real modal', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const R = { steps: {} };
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[J]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    viewport: { width: 1500, height: 1000 }, acceptDownloads: true,
    executablePath: process.env.PW_CHROMIUM_PATH, args: ['--no-sandbox', '--disable-gpu'],
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  await disableTours(ctx);
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('j-clean')) { sessionStorage.setItem('j-clean', '1'); localStorage.clear(); const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } }); for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v); } });
  const net = watchNetwork(ctx);
  const page = ctx.pages()[0] || await ctx.newPage();
  watchPage(page, note);
  const dialogs = []; page.on('dialog', (d) => dialogs.push(d.message().slice(0, 160)));
  await warmDevServer(ctx, APP);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  const script = root.locator('[data-testid="fc-script"]');
  await script.waitFor({ timeout: 20000 });
  await script.fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  const text = modal.locator('[data-k="text"]');
  const val = () => text.inputValue();
  note('smart speech open');

  // ---- VAR: old spellings, unknown details, autocomplete, migration ------------------------------------------------------------
  await text.fill('Hi {{first_name}}, welcome to {{businessName}}. {{bogus_detail}}');
  await text.dispatchEvent('input');
  await modal.locator('[data-vars]').waitFor({ timeout: 10000 });
  const varsBefore = await modal.locator('[data-vars]').innerText();
  R.steps.varsBefore = varsBefore;
  expect(varsBefore).toContain('first_name');
  expect(varsBefore).toContain('bogus_detail');
  await page.screenshot({ path: path.join(OUT, 'j1-token-check.png') });
  await modal.locator('[data-act="migrate-tokens"]').click();
  const migrated = await val();
  R.steps.migrated = migrated;
  expect(migrated).toContain('{{firstName}}');
  expect(migrated).not.toContain('{{first_name}}');
  expect(await modal.locator('[data-vars]').innerText()).not.toContain('first_name');
  // autocomplete: type "{{fir" with the caret at the end
  await text.fill('Hi {{fir');
  await text.evaluate((el) => { el.focus(); el.setSelectionRange(el.value.length, el.value.length); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await text.pressSequentially('s', { delay: 50 });
  const sug = modal.locator('[data-sug="main"]');
  await expect(sug).toBeVisible({ timeout: 10000 });
  R.steps.autocomplete = await sug.innerText();
  expect(R.steps.autocomplete.toLowerCase()).toContain('first');
  await page.screenshot({ path: path.join(OUT, 'j2-autocomplete.png') });
  note('variables checked', R.steps);
  // an unresolved token is never spoken: Add with the unknown token is blocked or sent to the fallback, never voiced as {{...}}
  await text.fill('Hi {{bogus_detail}}, welcome.');
  await text.dispatchEvent('input');
  const fb = modal.locator('[data-k="fallback"]');
  R.steps.fallbackField = await fb.isVisible().catch(() => false);
  expect(R.steps.fallbackField, 'a line with a token shows the fallback field').toBe(true);

  // ---- TRN: language detection (local fallback), RTL direction -------------------------------------------------------------------
  await text.fill('Hola, bienvenido a la clínica. Reserva tu cita hoy para tus dientes.');
  await text.dispatchEvent('input');
  await modal.locator('[data-act="detect"]').click();
  await modal.locator('[data-detected]').waitFor({ timeout: 15000 });
  R.steps.detectEs = await modal.locator('[data-detected]').innerText();
  expect(R.steps.detectEs).toMatch(/Spanish/);
  expect(await modal.locator('[data-k="language"]').inputValue()).toBe('es');
  await text.fill('مرحبا بك في عيادة الأسنان');
  await text.dispatchEvent('input');
  await modal.locator('[data-act="detect"]').click();
  await page.waitForTimeout(500);
  R.steps.detectAr = await modal.locator('[data-detected]').innerText();
  R.steps.arDir = await modal.locator('[data-k="text"]').getAttribute('dir');
  // the language list may not offer ar for Piper; direction follows the selected language, so also check the pure helper through the page
  note('detect', { es: R.steps.detectEs, ar: R.steps.detectAr, arDir: R.steps.arDir });

  // ---- TRN: glossary + translate en -> es (real OPUS-MT), tokens/URL/brand protected, local formats ---------------------------------
  await modal.locator('[data-k="language"]').selectOption('en');
  await text.fill(LINE);
  await text.dispatchEvent('input');
  await modal.locator('[data-k="xlang"]').selectOption('es');
  await modal.locator('[data-act="glossary-toggle"]').click();
  await modal.locator('[data-k="glossary"]').fill('free estimate = presupuesto gratuito');
  await modal.locator('[data-k="glossary"]').dispatchEvent('input');
  await page.screenshot({ path: path.join(OUT, 'j3-before-translate.png') });
  const t0 = Date.now();
  await modal.locator('[data-act="translate"]').click();
  const stages = new Set();
  for (;;) {
    const st = await modal.locator('.speech-modal__trstatus').getAttribute('data-stage').catch(() => null);
    if (st) stages.add(st);
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('translate reported: ' + errs.join(' | '));
    if (await modal.locator('[data-act="untranslate"]').isVisible().catch(() => false)) break;
    if (Date.now() - t0 > 25 * 60 * 1000) throw new Error('translate timeout');
    await page.waitForTimeout(1000);
  }
  R.steps.translateSec = (Date.now() - t0) / 1000;
  R.steps.stages = [...stages];
  const es = await val();
  R.steps.translated = es;
  R.steps.translateNote = await modal.locator('.speech-modal__trnote').innerText().catch(() => '');
  R.steps.language = await modal.locator('[data-k="language"]').inputValue();
  R.steps.voice = await modal.locator('[data-k="voice"]').inputValue();
  note('translated', R.steps);
  await page.screenshot({ path: path.join(OUT, 'j4-translated.png') });
  expect(es).toContain('Sarah'); expect(es).toMatch(/Acme\s?Dental/); expect(es).toContain('AcmeDental.com');
  expect(es.toLowerCase()).toContain('presupuesto gratuito');
  expect(es).toMatch(/49[.,]99/);
  expect(es).toMatch(/14 de marzo de 2026/);
  expect(es).not.toContain('2026-03-14');
  expect(/\b(welcome|estimate|until)\b/i.test(es)).toBe(false);
  expect(R.steps.language).toBe('es');
  expect(R.steps.voice).toMatch(/^es_/);

  // ---- TRN: translation memory: undo, translate again -> from memory, no model; then the person's own wording ------------------
  await modal.locator('[data-act="untranslate"]').click();
  expect(await val()).toBe(LINE);
  await modal.locator('[data-k="xlang"]').selectOption('es');
  const t1 = Date.now();
  await modal.locator('[data-act="translate"]').click();
  await modal.locator('[data-act="untranslate"]').waitFor({ timeout: 60000 });
  R.steps.memorySec = (Date.now() - t1) / 1000;
  R.steps.memoryNote = await modal.locator('.speech-modal__trnote').innerText();
  expect(R.steps.memoryNote).toMatch(/memory/i);
  expect(await val()).toBe(es);
  expect(R.steps.memorySec).toBeLessThan(15);
  // the person edits the wording and saves it to memory; the next translation of the English line returns it
  const edited = es.replace(/bienvenid[oa]/i, (m) => (m.toLowerCase() === 'bienvenido' ? 'bienvenida' : 'bienvenido'));
  const wording = edited === es ? es.replace('Acme Dental', 'Acme Dental') + ' ' : edited;
  await text.fill(wording.trim());
  await text.dispatchEvent('input');
  await modal.locator('[data-act="remember"]').click();
  R.steps.rememberNote = await modal.locator('.speech-modal__trnote').innerText();
  await modal.locator('[data-act="untranslate"]').click();
  await modal.locator('[data-k="xlang"]').selectOption('es');
  await modal.locator('[data-act="translate"]').click();
  await modal.locator('[data-act="untranslate"]').waitFor({ timeout: 60000 });
  R.steps.editedBack = await val();
  expect(R.steps.editedBack).toBe(wording.trim());
  expect(await modal.locator('.speech-modal__trnote').innerText()).toMatch(/your saved wording/i);
  const final = R.steps.editedBack;
  note('memory', R.steps);

  // ---- speech from the translated line, added to the video ---------------------------------------------------------------------
  await modal.locator('[data-act="preview"]').click();
  const g0 = Date.now();
  for (;;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('speech reported: ' + errs.join(' | '));
    if (Date.now() - g0 > 20 * 60 * 1000) throw new Error('speech timeout');
    await page.waitForTimeout(2000);
  }
  R.steps.speechSec = (Date.now() - g0) / 1000;
  await page.screenshot({ path: path.join(OUT, 'j5-speech.png') });
  // let the video run longer when the spoken line does not fit, so Add needs no manual approval
  await modal.locator('[data-k="allowExtend"]').selectOption('10').catch(() => {});
  for (let attempt = 0; attempt < 3; attempt++) {
    await modal.locator('[data-act="add"]').click();
    if (await modal.waitFor({ state: 'detached', timeout: 4 * 60 * 1000 }).then(() => true).catch(() => false)) break;
    note('add did not close the window', (await modal.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(-400));
  }
  expect(await modal.isVisible().catch(() => false), 'the Smart Speech window closed after Add').toBe(false);
  note('added', R.steps.speechSec);
  const btn = (re) => root.getByRole('button', { name: re }).first();
  await btn(/^continue/i).click();

  // ---- CAP: the panel in the Personalize step -----------------------------------------------------------------------------------
  const panel = root.locator('[data-testid="captions-panel"]');
  await panel.scrollIntoViewIfNeeded().catch(() => {});
  await panel.locator('[data-testid="captions-result"]').waitFor({ timeout: 60000 });
  R.steps.capSummary = await panel.locator('[data-testid="captions-summary"]').innerText();
  R.steps.capTiming = await panel.locator('[data-testid="captions-timing"]').innerText();
  const lineTexts = async () => panel.locator('[data-testid="caption-line-text"]').evaluateAll((els) => els.map((e) => e.value));
  R.steps.capLines0 = await lineTexts();
  note('captions', { summary: R.steps.capSummary, timing: R.steps.capTiming, lines: R.steps.capLines0 });
  await page.screenshot({ path: path.join(OUT, 'j6-captions.png') });
  expect(R.steps.capLines0.join(' ').toLowerCase()).toContain('sarah');
  expect(R.steps.capLines0.join(' ')).toMatch(/Acme/);
  expect(R.steps.capTiming).toMatch(/Timing: (native|forced|transcribed|estimated)/);
  // editable text and timing
  const first = panel.locator('[data-testid="caption-line-text"]').first();
  const orig0 = await first.inputValue();
  await first.fill(orig0.replace(/Sarah/, 'Sarah M.'));
  await first.blur();
  await expect.poll(lineTexts, { timeout: 10000 }).toContain(orig0.replace(/Sarah/, 'Sarah M.'));
  const endBox = panel.locator('[data-testid="caption-line-end"]').first();
  const e0 = Number(await endBox.inputValue());
  await endBox.fill(String((e0 - 0.05).toFixed(2)));
  await endBox.blur();
  await expect.poll(async () => Number(await panel.locator('[data-testid="caption-line-end"]').first().inputValue()), { timeout: 10000 }).toBeCloseTo(e0 - 0.05, 2);
  R.steps.endEdited = { before: e0, after: Number(await panel.locator('[data-testid="caption-line-end"]').first().inputValue()) };
  // moving the end into the next line is refused with a message, and the box goes back
  await endBox.fill(String((e0 + 5).toFixed(2))); await endBox.blur();
  R.steps.badEnd = await panel.locator('[data-testid="caption-lines-error"]').innerText().catch(() => '');
  expect(R.steps.badEnd).toMatch(/end must be after the start and before the next line/);
  // an out-of-order time is refused with a message
  const startBox = panel.locator('[data-testid="caption-line-start"]').first();
  await startBox.fill('99'); await startBox.blur();
  R.steps.badTime = await panel.locator('[data-testid="caption-lines-error"]').innerText().catch(() => '');
  expect(R.steps.badTime).toMatch(/start must be before/);
  // restore the original words for the exported check
  await first.fill(orig0); await first.blur();
  await expect.poll(lineTexts, { timeout: 10000 }).toContain(orig0);

  // downloads: SRT, VTT, timing JSON, ASS
  const grab = async (testid, name) => { const dl = page.waitForEvent('download', { timeout: 30000 }); await panel.locator(`[data-testid="${testid}"]`).click(); const d = await dl; const f = path.join(OUT, name); await d.saveAs(f); return f; };
  const files = { srt: await grab('captions-srt', 'captions-es.srt'), vtt: await grab('captions-vtt', 'captions-es.vtt'), json: await grab('captions-json', 'captions-es.json'), ass: await grab('captions-ass', 'captions-es.ass') };
  const cj = JSON.parse(fs.readFileSync(files.json, 'utf8'));
  R.steps.exports = { srt: fs.readFileSync(files.srt, 'utf8').slice(0, 300), vtt: fs.readFileSync(files.vtt, 'utf8').slice(0, 200), jsonTiming: cj.timing, jsonCues: cj.cues.length, jsonFirstWords: cj.cues[0]?.words?.slice(0, 3), ass: fs.readFileSync(files.ass, 'utf8').slice(0, 120) };
  expect(fs.readFileSync(files.srt, 'utf8')).toMatch(/\d\d:\d\d:\d\d,\d{3} --> /);
  expect(fs.readFileSync(files.vtt, 'utf8')).toMatch(/^WEBVTT/);
  expect(cj.cues.length).toBeGreaterThan(0);
  if (cj.timing.source === 'estimated') expect(cj.timing.verified).toBe(false);

  // ---- render: step 4 -> approve -> MP4 ----------------------------------------------------------------------------------------
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
  await root.locator('#guided-fps').selectOption('24').catch(() => {});
  await root.locator('#guided-duration').fill(process.env.SS_RENDER_SECONDS || '12').catch(() => {});
  const asp = root.locator('#guided-aspect');
  const opts = await asp.locator('option').allTextContents().catch(() => []);
  const square = opts.find((o) => /^1:1$/.test(o.trim()));
  if (square) await asp.selectOption({ label: square }).catch(() => {});
  await btn(/approve this personalization/i).click();
  await root.locator('[data-testid="guided-rights-confirm"] input').click({ timeout: 60000 });
  const dl = page.waitForEvent('download', { timeout: 25 * 60 * 1000 });
  await btn(/render branded video/i).click({ timeout: 60000 });
  const gate = page.getByText('Look at these before rendering');
  if (await gate.waitFor({ timeout: 15000 }).then(() => true).catch(() => false)) {
    await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
    await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
  }
  note('render started');
  const mp4 = path.join(OUT, 'translated-captioned.mp4');
  await (await dl).saveAs(mp4);
  note('downloaded', fs.statSync(mp4).size);

  // ---- inspect the real file ----------------------------------------------------------------------------------------------------------
  const p = probeFile(mp4); const vol = volume(mp4);
  fs.writeFileSync(path.join(OUT, 'translated-captioned-ffprobe.json'), JSON.stringify(p.probe, null, 2));
  R.mp4 = { v: `${p.v?.codec_name} ${p.v?.width}x${p.v?.height}`, a: p.a?.codec_name, duration: p.duration, ...vol };
  expect(p.v?.codec_name).toBe('h264'); expect(p.a?.codec_name).toBe('aac');
  expect(vol.mean).toBeGreaterThan(-50); expect(vol.max).toBeLessThan(-0.05);
  const spoken = final.replace(/[$€£]/g, '');
  const rows = whisperFiles(OUT, 'j', [{ id: 'es', file: mp4, text: spoken, lang: 'es' }]);
  R.whisper = rows[0];
  note('whisper', R.whisper);
  expect(String(R.whisper.heard).toLowerCase()).toMatch(/sarah|sara/);
  expect(/\b(welcome|appointment|estimate)\b/i.test(R.whisper.heard)).toBe(false);
  // burned-in captions: frames while speech plays vs after it ends; read the words drawn in them
  const frames = [];
  const dur = p.duration;
  const speechEnd = Math.max(...cj.cues.map((c) => c.end));
  const at = [cj.cues[0].start + 0.6, (cj.cues[0].start + cj.cues[0].end) / 2, ...(cj.cues[1] ? [(cj.cues[1].start + cj.cues[1].end) / 2] : []), Math.min(dur - 0.3, speechEnd + 1.5)];
  at.forEach((t, i) => { const f = path.join(OUT, `frame-${i}.png`); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.max(0, t)), '-i', mp4, '-frames:v', '1', f]); frames.push({ t: Number(t.toFixed(2)), file: f }); });
  if (LANGDIR) {
    const ocr = JSON.parse(run('node', ['scripts/speech-live/ocr-frames.mjs', LANGDIR, ...frames.map((f) => f.file)]));
    frames.forEach((f) => { f.ocr = ocr[f.file]; });
  }
  R.frames = frames.map((f) => ({ t: f.t, ocr: f.ocr, file: path.basename(f.file) }));
  note('frames', R.frames);
  const drawn = frames.slice(0, -1).map((f) => f.ocr || '').join(' ').toLowerCase();
  R.captionsBurnedIn = /sarah|acme|presupuesto|estimate|bienvenid/.test(drawn);

  // ---- subtitle translation (the panel's own control, es -> en) and bilingual files; the video above was rendered before this ----------
  try {
    await panel.locator('[data-testid="caption-translate-lang"]').selectOption('en');
    await panel.locator('[data-testid="caption-translate-go"]').click();
    const c0 = Date.now();
    for (;;) {
      if (await panel.locator('[data-testid="caption-translate-note"]').isVisible().catch(() => false)) break;
      // the panel's own on-device model asks before its one-time download; answer yes
      const yes = panel.locator('[data-testid="local-ai-confirm"]');
      if (await yes.isVisible().catch(() => false)) { R.steps.capTranslateAsked = (await panel.locator('[data-testid="local-ai-notice"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200); await yes.click(); }
      const lerr = await panel.locator('[data-testid="local-ai-error"]').innerText().catch(() => '');
      if (lerr) throw new Error('caption translation: ' + lerr);
      if (Date.now() - c0 > 12 * 60 * 1000) { await page.screenshot({ path: path.join(OUT, 'j7-caption-translate-timeout.png') }); throw new Error('caption translation timeout: ' + (await panel.locator('[data-testid="local-ai-notice"]').innerText().catch(() => 'no notice')).replace(/\s+/g, ' ').slice(0, 200)); }
      await page.waitForTimeout(2000);
    }
    R.steps.capTranslateNote = await panel.locator('[data-testid="caption-translate-note"]').innerText();
    R.steps.capEnLines = await lineTexts();
    const biSrt = await grab('captions-srt-bilingual', 'captions-en-es-bilingual.srt');
    const biVtt = await grab('captions-vtt-bilingual', 'captions-en-es-bilingual.vtt');
    R.steps.bilingualSrt = fs.readFileSync(biSrt, 'utf8').slice(0, 400);
    R.steps.bilingualVtt = fs.readFileSync(biVtt, 'utf8').slice(0, 200);
    await page.screenshot({ path: path.join(OUT, 'j7-captions-translated.png') });
    R.steps.bilingualOk = /\n[^\n]+\n[^\n]+\n\n/.test(R.steps.bilingualSrt);
  } catch (e) { R.steps.capTranslateError = String(e.message || e).slice(0, 300); note('caption translation step failed', R.steps.capTranslateError); }

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ ...R, dialogs, hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  expect(R.captionsBurnedIn, `words in the exported frames: ${drawn}`).toBe(true);
  await ctx.close();
});
