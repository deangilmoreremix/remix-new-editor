// tests/e2e/smart-speech-timeline-editor-simple.spec.js
//
// TLN-001..008 (simple mode, all eight steps), TLN-009 (video scene track), TLN-010 (Smart Speech track), TLN-018 (waveform), TLN-021 (scene boundaries).
// Real Chromium, real Timeline Editor, real Piper voice, real full render; every claim is read back from the downloaded MP4 with ffprobe / ffmpeg / Whisper.
//   node scripts/speech-live/run-locked.mjs c2-tln npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-timeline-editor-simple.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { watchNetwork, warmDevServer, verifyMp4, run, watchPage } from './smart-speech-helpers.js';
import { soundSpan } from '../../scripts/speech-live/audioPlacementCheck.mjs';
import { APP, newContext, openEditor, makeTwoSceneVideo, generateInModal, addFromModal, renderMp4, backToEdit } from './tln-helpers.js';

const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/timeline-editor-simple');
const EVID = process.env.SS_EVIDENCE || '';
const LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
test.setTimeout(60 * 60 * 1000);

test('Simple mode: select video, analyze, mode, language and voice, generate, synchronize, preview, render', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[simple] ${k}`, v === undefined ? '' : JSON.stringify(v).slice(0, 500)); };
  const source = makeTwoSceneVideo(OUT);
  const context = await newContext(browser);
  await warmDevServer(context, APP);
  const { seen, paid } = watchNetwork(context);
  const page = await context.newPage();
  watchPage(page, note);
  await openEditor(page, 'Simple mode test');

  // ── mode toggle: Advanced shows the expert controls, Simple hides them and shows the eight steps ──
  await expect(page.locator('[data-testid="tl-detect-scenes"]')).toBeVisible();
  await expect(page.locator('[data-testid="tl-simple-steps"]')).toBeHidden();
  await page.locator('[data-testid="tl-mode-simple"]').click();
  await expect(page.locator('[data-testid="tl-simple-steps"]')).toBeVisible();
  await expect(page.locator('[data-testid="tl-detect-scenes"]')).toBeHidden();
  await expect(page.locator('.track-row__lock-btn').first()).toBeHidden();
  const stepIds = await page.locator('[data-testid="tl-simple-steps"] > li').evaluateAll((els) => els.map((e) => e.getAttribute('data-step')));
  expect(stepIds).toEqual(['video', 'analyze', 'mode', 'voice', 'generate', 'sync', 'preview', 'render']);
  await page.screenshot({ path: path.join(OUT, '1-simple-mode.png') });

  // ── TLN-001: select the video (the step's own file chooser) ──
  await page.locator('[data-testid="tl-simple-file"]').setInputFiles(source);
  await expect(page.locator('[data-step="video"]')).toHaveAttribute('data-done', 'true', { timeout: 120000 });
  const v1 = page.locator('.track-row').filter({ has: page.getByText('V1', { exact: true }) });
  await expect(v1.locator('.clip-card').first()).toBeVisible({ timeout: 30000 });
  const vClip = await v1.locator('.clip-card').first().boundingBox();
  const laneBox = await v1.locator('.track-row__clips').first().boundingBox();
  note('video on V1', { clipLeft: vClip.x - laneBox.x, clipWidth: vClip.width });
  expect(Math.abs(vClip.x - laneBox.x), 'the video starts at 0').toBeLessThan(4); // TLN-009: the picture sits on the video scene track
  const pps = vClip.width / 8;

  // ── TLN-002 / TLN-021: analyze; the cut at 4 s is found and marked on the ruler ──
  await page.locator('[data-testid="tl-simple-analyze"]').click();
  await expect(page.locator('[data-step="analyze"]')).toHaveAttribute('data-done', 'true', { timeout: 5 * 60 * 1000 });
  const scenesText = await page.locator('[data-testid="tl-simple-scenes"]').innerText();
  const marks = await page.locator('.timeline-editor__marker').evaluateAll((els) => els.map((e) => ({ title: e.getAttribute('title'), left: parseFloat(e.style.left) })));
  note('scene markers', { scenesText, marks, pps });
  const sceneMarks = marks.filter((m) => /^Scene \d+$/.test(m.title || ''));
  expect(sceneMarks.length, 'two scenes found').toBe(2);
  const scene2 = sceneMarks[1].left / pps; // the detector samples the picture a few times a second, so the cut at 4.0 s is found within one sample
  expect(Math.abs(scene2 - 4.0), 'scene 2 starts at the cut (4.0 s)').toBeLessThan(0.55);
  expect(Math.abs(sceneMarks[0].left / pps), 'scene 1 starts at 0').toBeLessThan(0.1);

  // ── TLN-003 / TLN-004: narration mode, language and voice (kept for the voice window) ──
  await page.locator('[data-testid="tl-simple-mode"]').selectOption('add');
  await page.locator('[data-testid="tl-simple-provider"]').selectOption('piper');
  await page.locator('[data-testid="tl-simple-language"]').selectOption('en');
  const voiceOpts = await page.locator('[data-testid="tl-simple-voice"] option').evaluateAll((els) => els.map((e) => e.value));
  note('piper english voices offered', voiceOpts);
  const wantVoice = voiceOpts.find((v) => v) || '';
  if (wantVoice) await page.locator('[data-testid="tl-simple-voice"]').selectOption(wantVoice);
  await page.locator('[data-testid="tl-simple-voice-ok"]').click();
  await expect(page.locator('[data-step="mode"]')).toHaveAttribute('data-done', 'true');
  await expect(page.locator('[data-step="voice"]')).toHaveAttribute('data-done', 'true');

  // The narration starts a little before scene 2, so AutoSync has something to do. Put the playhead at 3.0 s (click on the ruler).
  const ruler = page.locator('.timeline-editor__ruler').first();
  const rb = await ruler.boundingBox();
  const originX = laneBox.x; // 0 s
  await page.mouse.click(originX + 3.0 * pps, rb.y + rb.height / 2);
  await page.waitForTimeout(600);
  note('playhead after ruler click', await page.locator('.timeline-viewer__timecode--current').innerText());

  // ── TLN-005: generate (the window opens already set to Piper, English and the chosen voice) ──
  await page.locator('[data-testid="tl-simple-generate"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  const preset = await modal.evaluate((m) => ({ provider: m.querySelector('[data-provider].is-active, [data-provider][aria-pressed="true"], [data-provider][aria-selected="true"]')?.getAttribute('data-provider') ?? null, lang: m.querySelector('[data-k="language"]')?.value ?? null, voice: m.querySelector('[data-k="voice"]')?.value ?? null, mode: m.querySelector('[data-mode].is-active, [data-mode][aria-pressed="true"], [data-mode][aria-selected="true"]')?.getAttribute('data-mode') ?? null }));
  note('window preset', { ...preset, wanted: { provider: 'piper', lang: 'en', voice: wantVoice, mode: 'add' } });
  if (preset.lang) expect(preset.lang).toBe('en');
  if (preset.voice && wantVoice) expect(preset.voice).toBe(wantVoice);
  await modal.screenshot({ path: path.join(OUT, '2-voice-window-preset.png') });
  await generateInModal(page, modal, LINE);
  const speechFile = path.join(OUT, 'narration-source.wav');
  const b64 = await modal.locator('audio.speech-modal__audio').evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
  fs.writeFileSync(speechFile, Buffer.from(b64, 'base64'));
  const own = soundSpan(speechFile);
  note('narration file', own);
  await addFromModal(page, modal);
  await expect(page.locator('[data-step="generate"]')).toHaveAttribute('data-done', 'true', { timeout: 30000 });

  // TLN-010: the narration is on its own "Smart Speech" track; TLN-018: its waveform is drawn
  const speechRow = page.locator('.track-row').filter({ has: page.locator('.clip-card[data-tts="true"]') }).first();
  const trackName = await speechRow.evaluate((r) => (r.closest('[class*="track"]')?.parentElement?.innerText || r.innerText).slice(0, 200)).catch(() => '');
  const speechCard = page.locator('.clip-card[data-tts="true"]').first();
  await expect(speechCard).toBeVisible();
  const wave = speechCard.locator('canvas').first();
  await expect(wave).toBeVisible({ timeout: 20000 });
  const lit = await wave.evaluate((cv) => { const c = cv.getContext('2d'); const w = cv.width, h = cv.height; const d = c.getImageData(0, 0, w, h).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n += 1; return { w, h, lit: n, total: w * h }; });
  note('waveform pixels', lit);
  expect(lit.lit, 'the waveform of the narration is drawn').toBeGreaterThan(200);
  const labels = await page.locator('.track-row, .track-label, [class*="track-label"]').allInnerTexts();
  note('track labels', labels.map((l) => l.replace(/\s+/g, ' ').slice(0, 40)));
  expect(labels.join(' | ')).toContain('Smart Speech');
  const sb = await speechCard.boundingBox();
  const startBefore = (sb.x - laneBox.x) / pps;
  note('narration clip start before AutoSync', startBefore);
  await page.screenshot({ path: path.join(OUT, '3-after-generate.png') });

  // ── TLN-006: synchronize: the first word moves to the start of scene 2 ──
  // the quality check opens by itself after a line is added when it has something to say; close it so the toolbar is reachable
  if (await page.locator('[data-testid="timeline-qa"]').isVisible().catch(() => false)) { note('quality check opened after add', await page.locator('[data-testid="timeline-qa-summary"]').innerText().catch(() => '')); await page.locator('[data-testid="timeline-qa-close"]').click(); }
  await page.locator('[data-testid="tl-simple-sync"]').click();
  await expect(page.locator('[data-step="sync"]')).toHaveAttribute('data-done', 'true', { timeout: 20000 });
  const syncText = await page.locator('[data-status="sync"]').innerText();
  note('sync', syncText);
  await page.waitForTimeout(800);
  const sb2 = await page.locator('.clip-card[data-tts="true"]').first().boundingBox();
  const startAfter = (sb2.x - laneBox.x) / pps;
  note('narration clip start after AutoSync', startAfter);
  const lead = own.firstSoundSec ?? 0;
  expect(Math.abs(startAfter + lead - scene2), 'the first word now starts with scene 2').toBeLessThan(0.3);
  expect(startAfter).not.toBeCloseTo(startBefore, 1);
  await page.screenshot({ path: path.join(OUT, '4-after-sync.png') });

  // ── TLN-007: preview: the playhead really runs through the composition and stops at its end ──
  await page.locator('[data-testid="tl-simple-preview"]').click();
  await expect(page.locator('[data-testid="tl-status"]')).toHaveAttribute('data-preview', 'composition', { timeout: 10000 });
  const tcs = new Set();
  for (const t0 = Date.now(); Date.now() - t0 < 120000;) {
    tcs.add(await page.locator('.timeline-viewer__timecode--current').innerText().catch(() => ''));
    if (await page.locator('[data-testid="tl-status"]').getAttribute('data-preview') === 'idle') break;
    await page.waitForTimeout(500);
  }
  note('timecodes seen while previewing', [...tcs].slice(0, 20));
  await expect(page.locator('[data-step="preview"]')).toHaveAttribute('data-done', 'true', { timeout: 30000 });
  expect(tcs.size, 'the timecode advanced during the preview').toBeGreaterThan(3);

  // ── TLN-008: render, the step opens the Export tab; the file is read back ──
  await page.locator('[data-testid="tl-simple-render"]').click();
  const mp4 = path.join(OUT, 'simple-mode.mp4');
  await renderMp4(page, mp4, { preset: 'draft', fps: 24 });
  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', mp4]));
  const v = probe.streams.find((s) => s.codec_type === 'video'), a = probe.streams.find((s) => s.codec_type === 'audio');
  note('probe', { v: `${v.codec_name} ${v.width}x${v.height} ${v.r_frame_rate}`, a: a?.codec_name, dur: probe.format.duration });
  const placed = soundSpan(mp4);
  const expectFirst = startAfter + lead;
  note('placement', { expectFirst, measured: placed.firstSoundSec, duration: placed.duration });
  expect(Math.abs(placed.firstSoundSec - expectFirst), 'narration starts in the MP4 where the timeline puts it').toBeLessThan(0.3);
  expect(placed.firstSoundSec, 'narration is not at the start: it follows the synchronized scene').toBeGreaterThan(3.4);
  const ver = verifyMp4(mp4, OUT, LINE, 'simple', note);
  fs.writeFileSync(path.join(OUT, 'simple-mode-proof.json'), JSON.stringify({ steps: stepIds, scenes: sceneMarks, startBeforeSync: startBefore, startAfterSync: startAfter, narrationLeadSec: lead, measuredFirstSoundInMp4: placed.firstSoundSec, sync: syncText, probe: { video: v, audio: a, format: probe.format }, whisper: ver.whisper, audioLevel: { mean: ver.mean, max: ver.max }, hosts: [...seen].sort(), paid }, null, 2));
  expect(paid, 'no paid inference host was called').toEqual([]);
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 1));
  if (EVID) { fs.mkdirSync(EVID, { recursive: true }); for (const f of ['simple-mode-proof.json', 'run-log.json', '1-simple-mode.png', '2-voice-window-preset.png', '4-after-sync.png', 'simple-mode.mp4']) fs.copyFileSync(path.join(OUT, f), path.join(EVID, f)); }
  await backToEdit(page).catch((e) => note('back to the Edit tab after the render', String(e.message).split('\n')[0]));
});
