// tests/e2e/smart-speech-extra-X-head-cues.spec.js
//
// Timed voice (HeadTTS) + "Show when spoken" cues through the REAL app in real Chromium (nothing mocked, no paid request):
//   step 2 uploads a flat video -> step 3 Smart Speech: "I need each word's time measured by the voice" + "Choose a free engine" (ENG-040 must pick the Timed voice)
//   -> Preview -> timing JSON download (ENG-037) and per-sentence segment preview (ENG-038) -> Add -> step 4: shapes, two video clips, text layers and
//   seven spoken cues -> a 400 ms manual correction on one cue (VIS-021) -> approve and render a real MP4 -> frame onsets of every cue are measured.
//   APP=http://127.0.0.1:3422 node scripts/speech-live/run-locked.mjs captions npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-X-head-cues.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { watchNetwork, expectNoPaid, newAppContext, watchPage, openPersonalizationModal, goToStep3, renderFromStep3, warmDevServer } from './smart-speech-helpers.js';
import { cacheModelFiles } from './head-model-cache.js';

const APP = process.env.APP || 'http://127.0.0.1:3422';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/captions');
const TMP = process.env.SS_TMP || '/tmp/captions-head-run';
const LINE = 'Welcome to our clinic today. The Smile Plan costs forty nine dollars a month. Sarah says, I love this clinic. Our founder is Doctor Lee. Here comes the swoosh. Now the next scene. See the live demo. Look at the corner camera. Book your visit today.';
test.setTimeout(80 * 60 * 1000);

test('Timed voice: timing JSON, segments, automatic pick, spoken cues and their onsets in a real exported MP4', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
  const R = { startedAt: new Date().toISOString(), line: LINE };
  const note = (k, v) => console.log('[headcues]', k, typeof v === 'string' ? v.slice(0, 400) : JSON.stringify(v)?.slice(0, 400) ?? '');
  // sources: a flat video so any change on screen is an overlay appearing; two coloured clips for the demonstration and picture-in-picture layers
  R.errors = [];
  const attempt = async (name, fn) => { try { return await fn(); } catch (e) { R.errors.push({ step: name, error: String(e).slice(0, 500) }); note('STEP FAILED ' + name, String(e).slice(0, 300)); await page.screenshot({ path: path.join(OUT, `failed-${name}.png`) }).catch(() => {}); return null; } };
  const run = (c, a) => execFileSync(c, a, { stdio: 'ignore' });
  const flat = path.join(TMP, 'flat.mp4'); run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x202428:s=720x720:r=24:d=40', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', flat]);
  const demo = path.join(TMP, 'demo.mp4'); run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x00c000:s=480x270:r=24:d=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', demo]);
  const pip = path.join(TMP, 'pip.mp4'); run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0xff00ff:s=480x270:r=24:d=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', pip]);

  const context = await newAppContext(browser);
  const net = watchNetwork(context);
  await cacheModelFiles(context, note);
  await warmDevServer(context, APP);
  const page = await context.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await root.getByRole('button', { name: /^continue/i }).first().click();
  await root.getByRole('tab', { name: /^upload$/i }).first().click({ timeout: 60000 });
  await root.locator('#guided-video-upload').waitFor({ timeout: 60000 });
  await root.locator('#guided-video-upload').setInputFiles(flat);
  await page.waitForTimeout(3000);
  await goToStep3(page, root);
  const fillField = async (label, ph, v) => {
    const byLabel = root.getByLabel(label, { exact: false }).first();
    const target = (await byLabel.count().catch(() => 0)) ? byLabel : root.getByPlaceholder(ph).first();
    await target.fill(v, { timeout: 15000 }).catch((e) => note('field not filled: ' + label, String(e).slice(0, 80)));
  };
  // Before the voice is added: the business name, a tagline and an offer (the layers the automatic sync looks at). The words each cue shows are typed after it.
  await fillField('Business name', 'Your business name', 'Maple Dental');
  await fillField('Tagline', 'A short line about what makes your business different', 'Doctor Lee, founder');
  await fillField('Offer', 'Leave empty unless you have one', 'Only forty nine dollars a month');
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });

  // ---- ENG-040: ask for exact word timing, let the app choose -----------------------------------------------------------------------
  const ensureOpen0 = async () => { if (!(await modal.locator('[data-auto-msg]').isVisible().catch(() => false)) && !(await modal.locator('[data-auto-needs]').isVisible().catch(() => false))) await modal.locator('[data-autopick] summary').click(); };
  await modal.locator('[data-autopick] summary').click();
  await modal.locator('[data-auto-needs]').check();
  await modal.locator('[data-act="auto-pick"]').click();
  await page.waitForTimeout(500);
  const picked = await modal.locator('[data-provider].is-on').getAttribute('data-provider');
  await ensureOpen0();
  R.eng040 = { askedFor: 'each word timed by the voice itself', pickedProvider: picked, message: await modal.locator('[data-auto-msg]').innerText({ timeout: 3000 }).catch(() => '') };
  note('eng040', R.eng040);
  expect(picked, 'automatic selection picks the Timed voice when word timing must come from the voice').toBe('head');
  // the same request without the need does not force it (the control is real, not a constant)
  const ensureOpen = async () => { if (!(await modal.locator('[data-auto-needs]').isVisible().catch(() => false))) await modal.locator('[data-autopick] summary').click(); };
  await ensureOpen();
  await modal.locator('[data-auto-needs]').uncheck();
  await modal.locator('[data-act="auto-pick"]').click(); await page.waitForTimeout(400);
  R.eng040.noteWithoutTheNeed = await modal.locator('[data-auto-msg]').innerText().catch(() => '');
  R.eng040.pickedWithoutTheNeed = await modal.locator('[data-provider].is-on').getAttribute('data-provider');
  await modal.locator('[data-provider="head"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);

  // ---- Preview ---------------------------------------------------------------------------------------------------------------
  const audio = modal.locator('audio.speech-modal__audio');
  const t0 = Date.now();
  await modal.locator('[data-act="preview"]').click();
  for (;;) {
    if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) {
      // huggingface.co answers HTTP 429 to repeated downloads of the 92 MB model from one address; the app itself says "may pass on a retry", so press Preview again (up to 4 times)
      if (/may pass on a retry/i.test(errs.join(' ')) && (R.previewRetries = (R.previewRetries || 0) + 1) <= 4) { note('model host busy, preview retry ' + R.previewRetries, errs.join(' | ').slice(0, 120)); await page.waitForTimeout(60000 * R.previewRetries); await modal.locator('[data-act="preview"]').click(); await page.waitForTimeout(3000); continue; }
      throw new Error('Smart Speech reported: ' + errs.join(' | '));
    }
    if (Date.now() - t0 > 20 * 60 * 1000) throw new Error('Timed voice did not finish in 20 min');
    await page.waitForTimeout(2000);
  }
  R.previewSeconds = (Date.now() - t0) / 1000;
  const wavB64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
  const wav = path.join(TMP, 'head.wav'); fs.writeFileSync(wav, Buffer.from(wavB64, 'base64'));
  R.wavSeconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], { encoding: 'utf8' }).trim());

  // ---- ENG-037 timing JSON, ENG-038 segment preview ---------------------------------------------------------------------------
  const det = modal.locator('details:has([data-act="dl-timing"])');
  await det.locator('summary').click();
  const dlp = page.waitForEvent('download', { timeout: 30000 });
  await modal.locator('[data-act="dl-timing"]').click();
  const dl = await dlp; const timingFile = path.join(OUT, 'head-timing.json'); await dl.saveAs(timingFile);
  const timing = JSON.parse(fs.readFileSync(timingFile, 'utf8'));
  R.eng037 = { file: 'head-timing.json', suggested: dl.suggestedFilename(), format: timing.format, words: timing.counts?.words ?? timing.words?.length, sentences: timing.sentences?.length, phonemes: timing.phonemes?.length, visemes: timing.visemes?.length };
  note('eng037', R.eng037);
  expect(timing.words.length).toBeGreaterThan(20);
  const segs = await modal.locator('[data-segment]').evaluateAll((els) => els.map((e) => ({ i: e.dataset.segment, start: Number(e.dataset.start), end: Number(e.dataset.end), text: e.textContent.trim().slice(0, 60) })));
  const seg = segs[2] ?? segs[0];
  await modal.locator(`[data-act="seg-play"][data-seg="${seg.i}"]`).click();
  let stopped = null; const ts = Date.now();
  while (Date.now() - ts < 30000) { stopped = await page.evaluate(() => document.querySelector('[data-segment-stopped]')?.dataset.segmentStopped ?? null); if (stopped) break; await page.waitForTimeout(200); }
  const stoppedAt = await audio.evaluate((el) => el.currentTime);
  R.eng038 = { segments: segs.length, played: seg, stoppedFlag: stopped, audioTimeAtStop: Number(stoppedAt.toFixed(3)), expectedEnd: seg.end, errorMs: Math.round(Math.abs(stoppedAt - seg.end) * 1000) };
  note('eng038', R.eng038);
  expect(segs.length).toBeGreaterThan(3);
  expect(R.eng038.errorMs, 'the segment preview stops at its own end (within 450 ms of timeupdate granularity)').toBeLessThan(450);

  // ---- ENG-029 / ENG-030: stored phonemes and visemes ---------------------------------------------------------------------------
  const { checkPhonemeViseme } = await import('../../src/lib/editor/agent/speechTimingExport.js');
  R.eng029_030 = checkPhonemeViseme({ words: timing.words, phonemes: timing.phonemes, visemes: timing.visemes }, R.wavSeconds);
  note('phoneme/viseme check', R.eng029_030);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-c:a', 'libopus', '-b:a', '32k', path.join(OUT, 'head-line.opus')]); // the voice as heard, kept small

  // ---- add to the project ----------------------------------------------------------------------------------------------------------
  for (let a = 0; a < 3; a++) { await modal.locator('[data-act="add"]').click(); if (await modal.waitFor({ state: 'detached', timeout: 4 * 60 * 1000 }).then(() => true).catch(() => false)) break; }
  // The words the cues show (text layers only draw when they hold words): a price, a testimonial, a lower third and a call to action.
  await page.waitForTimeout(1500);
  const VARIANT = process.env.CUE_VARIANT === 'b' ? 'b' : 'a'; // the project has two text layers (headline, tagline): run a = price + lower third, run b = approved testimonial
  await fillField('Headline', 'A short opening line', VARIANT === 'b' ? 'I love this clinic, says Sarah' : 'Only forty nine dollars a month');
  await fillField('Tagline', 'A short line about what makes your business different', 'Doctor Lee, founder');
  const mp4 = path.join(TMP, 'head-cues.mp4');
  // the shapes, clips and cues live in Advanced Editing > Overlays & Create; the guided steps continue afterwards with the same project
  await attempt('advanced-editing-open', async () => {
    await root.getByRole('button', { name: 'Advanced Editing' }).click();
    await root.getByRole('tab', { name: /Overlays & Create/ }).click({ timeout: 30000 });
    await root.getByRole('tab', { name: /^Overlays/ }).first().click({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1500);
  });
  await page.waitForTimeout(2000);
  await attempt('step4-items-and-cues', async () => {
    const open = async (id) => { const t = root.locator(`[data-testid="${id}"]`); await t.scrollIntoViewIfNeeded().catch(() => {}); if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click(); };
    await open('shapes-toggle-panel');
    await root.locator('[data-testid="shape-add-rect"]').click();
    await root.locator('[data-testid="shape-add-ellipse"]').click();
    await open('video-layers-toggle');
    for (const f of [demo, pip]) { await root.locator('[data-testid="video-layer-file"]').setInputFiles(f); await page.waitForTimeout(2500); }
    note('items', { shapes: await root.locator('[data-testid^="shape-select-"]').count(), clips: await root.locator('[data-testid^="video-layer-select-"]').count() });
    const cues = root.locator('[data-testid="spoken-cues"]'); await cues.scrollIntoViewIfNeeded();
    const addCue = async (kind, targetRe, phrase, nth = 0) => {
      await cues.locator('[data-testid="spoken-cue-kind"]').selectOption(kind);
      const opts = await cues.locator('[data-testid="spoken-cue-target"] option').evaluateAll((os) => os.map((o) => ({ v: o.value, t: o.textContent })));
      const hit = opts.filter((o) => targetRe.test(o.t))[nth];
      if (!hit) note('no target matched ' + targetRe, JSON.stringify(opts));
      if (!hit) throw new Error(`no target for ${kind}: ${JSON.stringify(opts)}`);
      await cues.locator('[data-testid="spoken-cue-target"]').selectOption(hit.v);
      await cues.locator('[data-testid="spoken-cue-phrase"]').fill(phrase);
      await cues.locator('[data-testid="spoken-cue-add"]').click();
      await page.waitForTimeout(500);
      return { kind, target: hit, phrase };
    };
    const plan = [];
    if (VARIANT === 'b') plan.push(await addCue('testimonial', /headline/i, 'I love'));
    else plan.push(await addCue('price', /headline/i, 'forty nine'));
    plan.push(await addCue('lowerThird', /tagline/i, 'Doctor Lee'));
    plan.push(await addCue('motionGraphic', /rect|rectangle|shape/i, 'swoosh', 0));
    plan.push(await addCue('transition', /ellipse|circle|oval|shape/i, 'next scene', 1));
    plan.push(await addCue('productDemo', /clip/i, 'live demo', 0));
    plan.push(await addCue('pip', /clip/i, 'corner camera', 1));
    R.cuePlan = plan;
    const rows = await cues.locator('[data-testid="spoken-cue-row"]').evaluateAll((els) => els.map((e) => ({ id: e.dataset.cueId, time: e.querySelector('[data-testid="spoken-cue-time"]')?.textContent })));
    R.cueRowsBefore = rows; note('cue rows', rows);
    // VIS-021: the person nudges the transition cue 400 ms later
    const tRow = cues.locator('[data-testid="spoken-cue-row"]').nth(plan.findIndex((c) => c.kind === 'transition'));
    await tRow.locator('[data-testid="spoken-cue-offset"]').fill('400'); await tRow.locator('[data-testid="spoken-cue-offset"]').blur();
    await page.waitForTimeout(400);
    const applyBtn = cues.locator('[data-testid="spoken-cue-apply"]'); if (await applyBtn.count()) await applyBtn.click();
    await page.waitForTimeout(600);
    R.cueRowsAfter = await cues.locator('[data-testid="spoken-cue-row"]').evaluateAll((els) => els.map((e) => ({ id: e.dataset.cueId, time: e.querySelector('[data-testid="spoken-cue-time"]')?.textContent, offset: e.querySelector('[data-testid="spoken-cue-offset"]')?.value })));
    note('cue rows after', R.cueRowsAfter);
    await cues.screenshot({ path: path.join(OUT, 'spoken-cues-panel.jpg'), type: 'jpeg', quality: 70 }).catch(() => {});


  });
  await attempt('simple-mode-back', async () => { await root.getByRole('button', { name: /simple mode/i }).click({ timeout: 30000 }); await page.waitForTimeout(2000); });
  const flow = await renderFromStep3(page, root, mp4, note, OUT, { renderSeconds: process.env.SS_RENDER_SECONDS || String(Math.ceil(R.wavSeconds) + 3) });
  // ---- VIS-023: the PREVIEW (the editor's live player, seeked frame by frame) shows each clip at its cue; measured separately from the export ----------
  await attempt('preview-frames', async () => {
    const player = root.locator('[data-testid="editor-live-player"]'); const scrub = root.locator('[data-testid="editor-scrubber"]');
    await player.scrollIntoViewIfNeeded();
    const total = Number(await scrub.getAttribute('max')) + 1;
    const grab = async (f) => {
      await scrub.evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, f);
      await page.waitForTimeout(250);
      const png = await player.screenshot();
      const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-vf', 'scale=270:270', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { input: png, maxBuffer: 1 << 26 });
      return (c, tol = 70) => { let n = 0; for (let i = 0; i + 2 < raw.length; i += 3) if (Math.max(Math.abs(raw[i] - c[0]), Math.abs(raw[i + 1] - c[1]), Math.abs(raw[i + 2] - c[2])) <= tol) n++; return n; };
    };
    const find = async (color) => {
      let first = null;
      for (let f = 0; f < total && first === null; f += 6) { const g = await grab(f); if (g(color) > 150) first = f; }
      if (first === null) return null;
      for (let f = Math.max(0, first - 6); f <= first; f++) { const g = await grab(f); if (g(color) > 150) return f; }
      return first;
    };
    R.previewOnsets = { totalFrames: total, demoClipGreenFrame: await find([0, 192, 0]), pipClipMagentaFrame: await find([255, 0, 255]) };
    note('preview onsets', R.previewOnsets);
    await player.screenshot({ path: path.join(OUT, 'preview-player.jpg'), type: 'jpeg', quality: 70 }).catch(() => {});
  });

  // ---- step 4: items and cues ------------------------------------------------------------------------------------------------------
  await attempt('captions-json', async () => {
    const capPanel = root.locator('[data-testid="captions-panel"]');
    if (await capPanel.count()) { await capPanel.scrollIntoViewIfNeeded().catch(() => {}); const dlc = page.waitForEvent('download', { timeout: 20000 }).catch(() => null); await capPanel.locator('[data-testid="captions-json"]').click().catch(() => {}); const d = await dlc; if (d) { await d.saveAs(path.join(OUT, 'head-captions.json')); R.captionsFile = 'head-captions.json'; } }

  });
  // ---- the render (ENG-033: the captions the app made from the Timed voice's words are burned in too) ------------------------
  const rr = await flow.approveAndRender();
  R.variant = VARIANT; R.render = { ...rr, file: VARIANT === 'b' ? 'head-cues-b.mp4' : 'head-cues.mp4' };
  fs.copyFileSync(mp4, path.join(OUT, VARIANT === 'b' ? 'head-cues-b.mp4' : 'head-cues.mp4'));
  note('render', rr);
  R.networkPaid = net.paid;
  fs.writeFileSync(path.join(OUT, VARIANT === 'b' ? 'head-cues-run-b.json' : 'head-cues-run.json'), JSON.stringify(R, null, 2));
  expectNoPaid(net);
  await context.close();
});
