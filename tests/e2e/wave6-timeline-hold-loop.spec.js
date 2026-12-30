// tests/e2e/wave6-timeline-hold-loop.spec.js
//
// Task 08: in the REAL Timeline Editor, a narration line longer than a short video clip. "Flexible" length with "Hold the last frame" (then "Play the
// video again") is chosen in the Smart Speech window, the line is added, and the MP4 is exported through the real Export tab. ffprobe checks the video
// and audio lengths; ffmpeg frame extraction checks that the extra seconds show the held last frame / the clip start again. Piper voice, no paid host.
//   W3_SPEC=wave6-timeline node scripts/speech-live/run-locked.mjs <owner> npx playwright test -c playwright.w3.config.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, expectNoPaid, run, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3231';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave6-timeline-hold-loop');
const CLIP_SEC = 3;
const SECOND_SEC = 2; // a second clip AFTER the scene: it must ripple later by exactly the extension
const LINE = 'Hi Sarah, welcome to Acme Dental. We are a family practice that has cared for this neighborhood for twenty years. Schedule your appointment today and see why our patients keep coming back.';
test.setTimeout(60 * 60 * 1000);

const dur = (f, sel) => Number(run('ffprobe', ['-v', 'error', '-select_streams', sel, '-show_entries', 'stream=duration', '-of', 'csv=p=0', f]).trim());
const frame = (video, t, out) => { run('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', video, '-frames:v', '1', out]); return out; };
const ssim = (a, b) => { const r = run('ffmpeg', ['-v', 'info', '-i', a, '-i', b, '-lavfi', 'ssim', '-f', 'null', '-']).toString(); return r; };
// ffmpeg prints ssim on stderr; execFileSync with encoding returns only stdout, so read it through a shell
const ssimOf = (a, b) => { const s = run('bash', ['-c', `ffmpeg -v info -i "${a}" -i "${b}" -lavfi ssim -f null - 2>&1 | grep -o "All:[0-9.]*" | tail -1`]); return Number(s.trim().replace('All:', '')); };

async function scenario(browser, kind, note) {
  fs.mkdirSync(OUT, { recursive: true });
  const work = path.join(process.env.SS_WORK || '/tmp/claude-0/s/371114032132/scratchpad/t8', kind);
  fs.mkdirSync(work, { recursive: true });
  const source = path.join(work, 'source-video.mp4');
  // footage WITH an audio track, so the linked sound clips (copied for the loop) are exercised and ffprobe can compare audio lengths
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=1280x720:rate=24:duration=${CLIP_SEC}`, '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=44100:duration=${CLIP_SEC}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', source]);
  const source2 = path.join(work, 'source-video-2.mp4');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=size=1280x720:rate=24:duration=${SECOND_SEC}`, '-f', 'lavfi', '-i', `sine=frequency=880:sample_rate=44100:duration=${SECOND_SEC}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', source2]);
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  await warmDevServer(context, APP);
  const net = watchNetwork(context);
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
  await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Hold and loop test');
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(source);
  await page.waitForTimeout(6000);
  const asset = page.getByText('source-video.mp4', { exact: false }).first();
  const lb = await page.getByText('V1', { exact: true }).first().boundingBox();
  const ab = await asset.boundingBox();
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
  await page.mouse.move(lb.x + 160, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
  await page.waitForTimeout(3000);
  const onLane = [];
  for (const el of await page.getByText('source-video.mp4', { exact: false }).all()) { const b = await el.boundingBox(); if (b && Math.abs(b.y + b.height / 2 - (lb.y + lb.height / 2)) < 30) onLane.push(b); }
  if (onLane.length) { // slide the clip to 0:00 so the exported file starts with it
    const c = onLane[0];
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2 - 400, c.y + c.height / 2, { steps: 20 }); await page.mouse.up();
    await page.waitForTimeout(1500);
  }
  // a second video clip AFTER the scene (V1, to the right of the first clip): the later-clip ripple is checked on it
  if (onLane.length) {
    const first = (await page.getByText('source-video.mp4', { exact: false }).all());
    let firstBox = null;
    for (const el of first) { const b = await el.boundingBox(); if (b && Math.abs(b.y + b.height / 2 - (lb.y + lb.height / 2)) < 30) { firstBox = b; break; } }
    // the first import button is gone once a video is on the timeline: hand the file to the same media-pool import the button uses
    const b64 = fs.readFileSync(source2).toString('base64');
    await page.evaluate(async (data) => {
      const bin = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const file = new File([bin], 'source-video-2.mp4', { type: 'video/mp4' });
      await new Promise((resolve) => { window.dispatchEvent(new CustomEvent('remix:import-files', { detail: { files: [file], resolve } })); setTimeout(resolve, 20000); });
    }, b64);
    await page.waitForTimeout(6000);
    const asset2 = page.getByText('source-video-2.mp4', { exact: false }).first();
    const a2 = await asset2.boundingBox();
    await page.mouse.move(a2.x + a2.width / 2, a2.y + a2.height / 2); await page.mouse.down();
    await page.mouse.move(Math.max(lb.x + 140, (firstBox ? firstBox.x + firstBox.width : lb.x + 300) + 220), lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
    await page.waitForTimeout(3000);
  }
  const startsOf = async (sub) => (await page.locator('.clip-card', { hasText: sub }).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-start'))))).sort((x, y) => x - y);
  const laterBefore = await startsOf('source-video-2');
  note(`${kind}: second clip after the scene (clip start seconds, picture and its sound)`, laterBefore);
  expect(laterBefore.length, 'the second clip is on the timeline').toBeGreaterThan(0);
  expect(laterBefore[0], 'and it starts after the scene').toBeGreaterThanOrEqual(CLIP_SEC - 0.05);
  // select the clip: the line then fits that scene
  const lane = (await page.getByText('source-video.mp4', { exact: false }).all());
  for (const el of lane) { const b = await el.boundingBox(); if (b && Math.abs(b.y + b.height / 2 - (lb.y + lb.height / 2)) < 30) { await page.mouse.click(Math.max(b.x + b.width / 2, lb.x + 120), b.y + b.height / 2); break; } }
  await page.waitForTimeout(800);
  note(`${kind}: video on V1 and selected`, { lanePieces: onLane.length });

  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); ;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
    await page.waitForTimeout(2000);
  }
  const speechB64 = await modal.locator('audio.speech-modal__audio').evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
  const speechFile = path.join(work, 'narration.wav'); fs.writeFileSync(speechFile, Buffer.from(speechB64, 'base64'));
  const narrationSec = dur(speechFile, 'a:0') || Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', speechFile]).trim());
  note(`${kind}: narration length`, { narrationSec, clipSec: CLIP_SEC });
  expect(narrationSec, 'the line is longer than the clip').toBeGreaterThan(CLIP_SEC + 2);

  // ── the duration-fit controls in the Timeline Editor window: fixed vs flexible, max extension, scene lock, hold/loop ──
  const panel = modal.locator('[data-fit-panel]');
  await expect(panel).toBeVisible();
  await expect(modal.locator('[data-testid="fit-length-mode"]')).toBeVisible();
  await expect(modal.locator('[data-fit="sceneLock"]')).toBeVisible();
  await modal.locator('[data-testid="fit-length-mode"]').selectOption('flexible');
  await expect(modal.locator('[data-testid="fit-extend-limit"]')).toBeVisible();
  await modal.locator('[data-testid="fit-extend-limit"]').selectOption('10');
  await expect(modal.locator('[data-testid="fit-hold"]')).toBeVisible();
  await modal.locator('[data-testid="fit-hold"]').selectOption(kind);
  await page.waitForTimeout(500);
  const status = await modal.locator('[data-fit-status]').innerText();
  const estimateNote = await modal.locator('[data-fit-estimate]').count();
  note(`${kind}: estimate note shown with the preview figure`, { estimateNote, status });
  expect(estimateNote, 'the preview figure is labelled an estimate when the line will be spoken again').toBeGreaterThan(0);
  note(`${kind}: fit status`, status);
  const extendSec = Number((/Scene extended ([\d.]+) s/.exec(status) || [])[1]);
  expect(extendSec, 'the fit report says how long the scene was made').toBeGreaterThan(2);
  await page.screenshot({ path: path.join(OUT, `${kind}-fit-controls.png`) });
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(3000);
  const qa = page.locator('[role="dialog"]').filter({ hasText: /quality|check/i }).first();
  if (await qa.isVisible().catch(() => false)) await page.keyboard.press('Escape');
  await page.screenshot({ path: path.join(OUT, `${kind}-timeline-after-add.png`) });
  // what was really placed (not the estimate shown before Add): the audio file's own length, reported by the Timeline Editor after Add
  const addedStatus = await page.locator('[data-status="added"]').first().innerText({ timeout: 3000 }).catch(() => '');
  note(`${kind}: added line`, addedStatus);

  // ── ONE undo puts the scene back (picture, held / looped pieces, narration), ONE redo brings them all back; the later clip moves back and forth with it ──
  const clipCount = () => page.locator('.clip-card').count();
  const cards = await page.locator('.clip-card').evaluateAll((els) => els.map((e) => ({ t: (e.textContent || '').slice(0, 30), start: Number(e.getAttribute('data-start')), w: e.getBoundingClientRect().width, tts: e.getAttribute('data-tts') })));
  note(`${kind}: every clip card after the add`, cards.map((c) => ({ ...c, w: Math.round(c.w) })));
  const pps = cards.find((c) => /^source-video\.mp4/.test(c.t) && c.start === 0).w / CLIP_SEC; // pixels per second, from the original 3 s clip
  const scenePieces = cards.filter((c) => /^source-video\.mp4/.test(c.t) && !/\(audio\)/.test(c.t));
  const sceneEnd = Math.max(...scenePieces.map((c) => c.start + c.w / pps));
  const narr = cards.find((c) => c.tts === 'true');
  const sceneExtension = Math.round((sceneEnd - CLIP_SEC) * 100) / 100;
  const laterAfter = await startsOf('source-video-2');
  const rippleSec = Math.round((laterAfter[0] - laterBefore[0]) * 1000) / 1000;
  note(`${kind}: ripple`, { laterBefore, laterAfter, rippleSec, sceneEnd, sceneExtension, narrationEnd: narr && narr.start + narr.w / pps, fitStatusEstimate: extendSec, pieces: scenePieces.length });
  expect(sceneExtension, 'the scene got longer').toBeGreaterThan(2);
  expect(laterAfter.length).toBe(laterBefore.length);
  for (const x of laterAfter) expect(Math.abs(x - laterBefore[0] - rippleSec), 'the later clip and its sound move together').toBeLessThan(0.01);
  expect(Math.abs(rippleSec - sceneExtension), 'the later clip moved right by exactly the extension of the scene').toBeLessThan(0.05);
  expect(Math.abs((narr.start + narr.w / pps) - sceneEnd), 'the scene ends where the narration ends').toBeLessThan(0.1);
  // the line after Add reports the length of the audio that was really placed: the narration clip on the timeline is that long (within one frame), and it is NOT the preview's length (the fit sped it up)
  const placedSec = narr.w / pps;
  if (addedStatus) {
    const shown = Number((/Added ([\d.]+) s of narration/.exec(addedStatus) || [])[1]);
    note(`${kind}: placed narration`, { addedLine: shown, clipCardSec: Number(placedSec.toFixed(3)), previewAudioSec: narrationSec });
    expect(Math.abs(shown - placedSec), 'the "Added" line equals the placed narration clip length (within a frame)').toBeLessThan(1 / 24 + 0.03);
    expect(Math.abs(shown - sceneExtension - CLIP_SEC), 'and the scene was extended to hold exactly that audio').toBeLessThan(0.1);
  }
  await page.waitForTimeout(8000); // let background media work after the add settle: it must not add undo steps of its own (it used to, which made Undo do nothing for the loop)
  const afterAdd = await clipCount();
  const redoBtn = page.locator('[data-testid="tl-redo"]');
  await page.locator('[data-testid="tl-undo"]').click(); await page.waitForTimeout(1500);
  const afterUndo = await clipCount();
  const laterUndone = await startsOf('source-video-2');
  note(`${kind}: undo 1`, { clipCards: afterUndo, redoEnabled: await redoBtn.isEnabled(), laterStarts: laterUndone });
  await page.screenshot({ path: path.join(work, `${kind}-undo-1.png`) });
  await page.waitForTimeout(4000); // nothing may re-push the undone state
  expect(await clipCount(), 'still undone after the background settles').toBe(afterUndo);
  expect(afterUndo, 'one undo removes what the add made').toBeLessThan(afterAdd);
  expect(await redoBtn.isEnabled(), 'Redo is enabled after undo').toBe(true);
  expect(Math.abs(laterUndone[0] - laterBefore[0]), 'the later clip is back where it was').toBeLessThan(0.01);
  await redoBtn.click(); await page.waitForTimeout(1500);
  const afterRedo = await clipCount();
  const laterRedone = await startsOf('source-video-2');
  note(`${kind}: undo/redo clip cards`, { afterAdd, afterUndo, afterRedo, laterRedone });
  expect(afterRedo, 'one redo brings it all back').toBe(afterAdd);
  expect(Math.abs(laterRedone[0] - laterAfter[0]), 'the later clip moved right again').toBeLessThan(0.01);
  expect(await redoBtn.isEnabled(), 'nothing left to redo').toBe(false);

  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  await page.locator('.export-settings__render-btn').waitFor({ timeout: 30000 });
  await expect(page.locator('.export-settings__render-btn')).toBeEnabled({ timeout: 30000 });
  await page.waitForTimeout(2500);
  const fast = page.locator('[data-testid="export-fast-audio"]');
  if (await fast.isVisible().catch(() => false) && await fast.isChecked().catch(() => false)) await fast.uncheck();
  await page.locator('[data-testid="export-preset-draft"]').click().catch(() => {});
  const dl = page.waitForEvent('download', { timeout: 15 * 60 * 1000 });
  await page.locator('.export-settings__render-btn').click();
  const mp4 = path.join(OUT, `${kind}.mp4`); await (await dl).saveAs(mp4);
  const verdict = expectNoPaid(net); // same test as the generation: fails on an empty capture or any paid endpoint
  note(`${kind}: paid-request check`, { captured: verdict.total, hosts: verdict.hosts, paid: verdict.paid });
  await context.close();
  return { mp4, narrationSec, extendSec, work, rippleSec, laterStart: laterAfter[0], sceneExtension };
}

test('Timeline Editor: long narration holds the last frame, then loops the clip, in preview-less export (ffprobe + frames)', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[hold] ${k}`, v === undefined ? '' : JSON.stringify(v).slice(0, 400)); };
  const results = {};
  for (const kind of (process.env.SS_KINDS || 'freeze,loop').split(',')) {
    const { mp4, narrationSec, extendSec, work, rippleSec, laterStart, sceneExtension } = await scenario(browser, kind, note);
    const v = dur(mp4, 'v:0'), a = dur(mp4, 'a:0');
    note(`${kind}: exported`, { videoSec: v, audioSec: a, narrationSec });
    // the video is the scene plus the extra seconds: at least as long as the line, and not much longer
    // the line was sped up and stretched by the fit, so the file is the clip plus the extension the fit report named
    // the exported video is: the scene, its extension, then the second clip pushed later by exactly that extension
    note(`${kind}: expected export length`, { sceneSec: CLIP_SEC, sceneExtension, rippleSec, laterStart, secondSec: SECOND_SEC, expected: laterStart + SECOND_SEC });
    expect(Math.abs(v - (laterStart + SECOND_SEC)), 'video = scene + extension + second clip').toBeLessThan(0.6);
    expect(Math.abs(v - a), 'video and audio lengths match').toBeLessThan(0.6);
    const f = (t, n) => frame(mp4, t, path.join(work, `${kind}-${n}.png`));
    const endT = CLIP_SEC + 1.2; // well into the extra time (the encoder needs a moment to settle on a still picture)
    const lateA = f(endT, 'a'), lateB = f(Math.min(v - 0.4, endT + 1.5), 'b'), lateC = f(Math.min(v - 0.15, endT + 2.5), 'c');
    const early = f(0.5, 'early'), earlyAgain = f(CLIP_SEC + 0.5, 'again'), mid = f(1.5, 'mid'), lastOfClip = f(CLIP_SEC - 0.2, 'lastclip');
    results[kind] = { rippleSec, laterStart, ssimLateBC: ssimOf(lateB, lateC), ssimLateAB: ssimOf(lateA, lateB), ssimHeldVsStart: ssimOf(lateB, early), ssimLateAC: ssimOf(lateA, lateC), ssimToLastClipFrame: ssimOf(lateB, lastOfClip), ssimStartVsAgain: ssimOf(early, earlyAgain), ssimStartVsMid: ssimOf(early, mid), videoSec: v, audioSec: a, narrationSec };
    note(`${kind}: frame comparison`, results[kind]);
    // the test picture prints its own time code: these frames show which part of the clip the extra seconds contain
    for (const [n, src] of [['clip-last-frame', lastOfClip], ['extra-seconds-early', lateA], ['extra-seconds-late', lateC], ['clip-first-frame', early], ['extra-seconds-start-again', earlyAgain]]) fs.copyFileSync(src, path.join(OUT, `${kind}-${n}.png`));
    if (kind === 'freeze') {
      expect(results.freeze.ssimLateBC, 'frames 1 s apart in the extra seconds are identical').toBeGreaterThan(0.999);
      expect(results.freeze.ssimLateAB, 'and the picture early in the extra time is the same one (re-encode noise only)').toBeGreaterThan(0.96);
      expect(results.freeze.ssimStartVsMid, 'the clip itself still moves').toBeLessThan(0.95);
      expect(results.freeze.ssimToLastClipFrame, 'the held picture is the end of the clip, not its start').toBeGreaterThan(results.freeze.ssimHeldVsStart + 0.05);
    } else {
      expect(results.loop.ssimStartVsAgain, 'the clip start comes back in the extra seconds').toBeGreaterThan(0.9);
      expect(results.loop.ssimStartVsAgain).toBeGreaterThan(results.loop.ssimStartVsMid + 0.02);
      expect(results.loop.ssimLateBC, 'the footage keeps moving (not a held frame)').toBeLessThan(0.97);
    }
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results, log }, null, 2));
});
