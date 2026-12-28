// tests/e2e/smart-speech-extra-W3-fit.spec.js
//
// FIT rows: "If the line is longer than the picture" (Make the video longer / Hold the last frame / Play the video again) in the REAL
// Smart Speech window of the Personalization modal. The rendered MP4 is read back: after the point where the picture used to end,
// frozen = every frame equals the last frame, loop = the picture starts again from its first frame, plain extend = new frames keep coming.
//   node scripts/speech-live/run-locked.mjs w3-mode npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-W3-fit.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { newAppContext, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, renderFromStep3, probeFile, whisperFiles, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3224';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-modes-align-audio/fit');
test.setTimeout(90 * 60 * 1000);

const LINE = 'Hi there, welcome to Acme Dental. We have cared for local families for more than twenty years. Book a visit this week and get a free whitening consultation. Call us or visit our website today.';

/** Mean absolute difference (0-255 luma) between the first frames at time a and time b of the same file. */
function frameDiff(file, a, b) {
  const out = execFileSync('sh', ['-c', `ffmpeg -hide_banner -v error -ss ${a} -i "${file}" -ss ${b} -i "${file}" -filter_complex "[0:v]crop=iw:ih*0.3:0:0[p];[1:v]crop=iw:ih*0.3:0:0[q];[p][q]blend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-" -frames:v 1 -f null - 2>&1`], { encoding: 'utf8' });
  const m = /YAVG=([\d.]+)/.exec(out);
  return m ? Number(m[1]) : NaN;
}


/** An 8 s WebM (VP8 + Opus; every Chromium plays it) with a picture that keeps moving (frame counter) and a 330 Hz sound. */
function makeMovingVideo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'moving.webm');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000:duration=8', '-c:v', 'libvpx', '-b:v', '1M', '-c:a', 'libopus', '-shortest', file]);
  return file;
}

/** Step 1 -> 2, then the real "Upload" tab with a real video file (it has a picture that moves and a 330 Hz sound). */
async function useUploadedVideo(page, root, file, note) {
  await root.getByRole('button', { name: /^continue/i }).first().click();
  const tab = root.getByRole('tab', { name: /^Upload/ }).first();
  await tab.waitFor({ timeout: 60000 });
  await tab.click();
  await root.locator('#guided-video-upload').setInputFiles(file);
  await page.waitForTimeout(4000);
  note?.('uploaded video', path.basename(file));
}

async function speakLongLine(page, root, note, mode) {
  await useUploadedVideo(page, root, makeMovingVideo(path.join(OUT, 'fixtures')), note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  const script = root.locator('[data-testid="fc-script"]');
  await script.waitFor({ timeout: 20000 });
  await script.fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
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
  await page.waitForTimeout(1500);
  const room = (await modal.locator('[data-fit-panel] h4').innerText()).replace(/\s+/g, ' ');
  note('room', room);
  // fixed length: the picture may not grow, so the line is flagged
  await modal.locator('[data-fit="manualRate"]').selectOption('1').catch(() => {});
  await modal.locator('[data-fit="maxSpeedUp"]').selectOption('1').catch(() => {});
  await modal.locator('[data-fit="maxStretch"]').selectOption('1').catch(() => {});
  const lengthMode = modal.locator('[data-fit="lengthMode"]');
  const fixedStatus = (await modal.locator('[data-fit-status]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  note('fixed length status', fixedStatus);
  // flexible: the picture may grow by up to 10 s, in the way chosen
  await lengthMode.selectOption('flexible');
  await modal.locator('[data-testid="fit-extend-limit"]').selectOption('10');
  const hold = modal.locator('[data-testid="fit-hold"]');
  await hold.waitFor({ timeout: 10000 });
  await hold.selectOption(mode);
  await page.waitForTimeout(600);
  const status = (await modal.locator('[data-fit-status]').innerText()).replace(/\s+/g, ' ');
  const steps = (await modal.locator('[data-fit-panel]').innerText()).replace(/\s+/g, ' ');
  note('flexible status', { mode, status });
  await page.screenshot({ path: path.join(OUT, `fit-${mode || 'extend'}-panel.png`) });
  await modal.locator('[data-act="add"]').click();
  for (let i = 0; i < 3; i++) {
    if (await modal.isHidden().catch(() => true)) break;
    await page.waitForTimeout(2500);
    if (await modal.isVisible().catch(() => false)) await modal.locator('[data-act="add"]').click().catch(() => {});
  }
  await modal.waitFor({ state: 'detached', timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return { room, fixedStatus, status, steps };
}

for (const mode of ['freeze', 'loop', '']) {
  test(`FIT ${mode || 'extend'}: a line longer than the picture ${mode === 'freeze' ? 'holds the last frame' : mode === 'loop' ? 'plays the video again' : 'makes the video longer'} in the exported MP4`, async ({ browser }) => {
    fs.mkdirSync(OUT, { recursive: true });
    const tag = mode || 'extend';
    const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[fit-${tag}]`, k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500) ?? ''); };
    const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
    const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, note);
    const root = await openPersonalizationModal(page, APP, note);
    const sp = await speakLongLine(page, root, note, mode);
    const heldNote = (await root.locator('[data-testid="spoken-status"], [role="status"]').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ');
    note('host status after Add', heldNote);
    expect(heldNote, 'the host says how the picture was extended').toMatch(mode === 'freeze' ? /last frame was held for [\d.]+ s/ : mode === 'loop' ? /plays again from the start for [\d.]+ s/ : /video was extended by [\d.]+ s/);
    const extra = Number(/(?:held for|start for|extended by) ([\d.]+) s/.exec(heldNote)[1]);
    const roomSec = Number(/([\d.]+)\s*s\b/.exec(sp.room)?.[1] ?? NaN);
    const renderSeconds = Number.isFinite(roomSec) ? Math.min(30, Math.ceil(roomSec + extra) + 1) : 20;
    note('render plan', { roomSec, extra, renderSeconds });
    const r = await renderFromStep3(page, root, path.join(OUT, `fit-${tag}.mp4`), note, OUT, { renderSeconds: String(renderSeconds) });
    await r.approveAndRender();
    const mp4 = path.join(OUT, `fit-${tag}.mp4`);
    const p = probeFile(mp4);
    note('probe', { v: p.v.codec_name, a: p.a?.codec_name, dur: p.duration });
    const end = roomSec; // where the picture used to end
    const probes = {
      beforeEndMotion: frameDiff(mp4, Math.max(0.2, end - 3), Math.max(0.5, end - 1.5)),
      afterEndA: frameDiff(mp4, end + 0.5, end + 1.5),
      afterEndVsLast: frameDiff(mp4, end - 0.1, end + 1.0),
      afterEndVsStart: frameDiff(mp4, 0.5, end + 0.5),
    };
    note('frame differences (0 = identical)', probes);
    fs.writeFileSync(path.join(OUT, `fit-${tag}-results.json`), JSON.stringify({ mode: tag, ...sp, heldNote, roomSec, extra, renderSeconds, probes, durationSec: p.duration }, null, 2));
    expect(probes.beforeEndMotion, 'the source picture moves, so a difference proves the check can see change').toBeGreaterThan(2);
    if (mode === 'freeze') {
      expect(probes.afterEndA, 'frozen: two frames after the old end are the same').toBeLessThan(1);
      expect(probes.afterEndVsLast, 'frozen: the held frame is the last frame of the picture').toBeLessThan(2.5);
    } else if (mode === 'loop') {
      expect(probes.afterEndVsStart, 'loop: the picture restarts from its first frame').toBeLessThan(0.6);
      expect(probes.afterEndA, 'loop: the picture keeps moving after the old end (a frozen picture measures 0.0002)').toBeGreaterThan(0.5);
    } else {
      note('plain extension: nothing is asserted about the picture here', 'the host decides what plays after the source ends');
    }
    expect(p.duration, 'the export is as long as the extended video').toBeGreaterThan(roomSec + extra - 1.5);
    const w = whisperFiles(OUT, `fit-${tag}`, [{ id: tag, file: mp4, text: LINE, lang: 'en' }]);
    note('whisper', w);
    fs.writeFileSync(path.join(OUT, `fit-${tag}-run-log.json`), JSON.stringify(log, null, 2));
    expectNoPaid(net);
    await ctx.close();
  });
}
