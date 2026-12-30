// tests/e2e/smart-speech-extra-Z-scene-pick.spec.js
//
// FIT-028 "Selected scene detection": in the REAL Personalization Modal the person picks a layer by hand and gives it a start time ("Shown from"). Smart Speech
// then names that layer's span as the room ("selected layer ... (2.0-5.0 s)"), fits the line into it, and the exported MP4 starts the voice when that layer appears.
// The first look (no layer picked) says "the whole video"; the picked layer changes it. ffprobe/ffmpeg + Whisper read the exported file.
//   APP=http://127.0.0.1:3471 node scripts/speech-live/run-locked.mjs feat2 npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-Z-scene-pick.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { newAppContext, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, renderFromStep3, probeFile, whisperFiles, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3471';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/feat2-scene-pick');
const EV = path.join(process.cwd(), 'docs/evidence/smart-speech/feat2');
const LINE = 'Call us today to book your visit.';
const FROM = 2;
test.setTimeout(60 * 60 * 1000);

const firstSoundSec = (file) => {
  const out = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "${file}" -vn -af silencedetect=noise=-40dB:d=0.03 -f null - 2>&1`], { encoding: 'utf8' });
  const e = /silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/.exec(out);
  return e && Number(e[1]) < 0.01 ? Number(e[2]) : 0;
};

test('FIT-028: a layer picked by hand and timed becomes the room for the line, and the export speaks it there', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(EV, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[scene-pick]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 600) ?? ''); };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  // step 4 holds the layer editor; the layer is picked there and timed, then the person goes back to step 3 where the line is written
  await root.getByRole('button', { name: /^continue/i }).first().click();
  await root.locator('[role="button"][aria-label^="Select "]').first().waitFor({ timeout: 60000 });
  const rows = await root.locator('[role="button"][aria-label^="Select "]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  note('layers offered', rows);
  const pickLabel = process.env.PICK || rows.find((l) => /tagline/i.test(l)) || rows[0];
  note('picked by hand', pickLabel);
  await goToStep3(page, root);
  const open = async (label) => {
    await root.locator('[data-testid="free-content-toggle"]').click();
    await root.locator('[data-testid="fc-script"]').fill(LINE);
    await root.locator('[data-testid="fc-speak-script"]').click();
    const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-fit-panel]').first().waitFor({ timeout: 10000 }).catch(() => {});
    return modal;
  };
  // 1. nothing picked: the room is the whole video
  let modal = await open();
  await modal.locator('[data-provider="local"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); ;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
    await page.waitForTimeout(2000);
  }
  await page.waitForTimeout(1200);
  const roomBefore = (await modal.locator('[data-fit-panel] h4').innerText()).replace(/\s+/g, ' ');
  note('room, nothing picked', roomBefore);
  await page.screenshot({ path: path.join(EV, 'scene-pick-before.png') });
  expect(roomBefore).toMatch(/the whole video/);
  await modal.locator('[data-act="close"], .speech-modal__close, button[aria-label="Close"]').first().click().catch(() => page.keyboard.press('Escape'));
  await modal.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  // 2. pick the layer, give it a start time
  await root.getByRole('button', { name: /^continue/i }).first().click();
  await root.locator(`[role="button"][aria-label="${pickLabel}"]`).first().click();
  await root.locator('[data-testid="inspector-tab-timing"]').click();
  const from = root.locator('input[aria-label="Shown from seconds"]'); await from.waitFor({ timeout: 15000 });
  await from.fill(String(FROM)); await from.blur();
  await page.waitForTimeout(800);
  await goToStep3(page, root);
  modal = await open();
  await modal.locator('[data-provider="local"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); ;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
    await page.waitForTimeout(2000);
  }
  await page.waitForTimeout(1200);
  const roomAfter = (await modal.locator('[data-fit-panel] h4').innerText()).replace(/\s+/g, ' ');
  const status = (await modal.locator('[data-fit-status]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  note('room, layer picked', { roomAfter, status });
  await page.screenshot({ path: path.join(EV, 'scene-pick-after.png') });
  expect(roomAfter, 'the picked layer is named as the room').toMatch(/selected layer/);
  expect(roomAfter).toMatch(new RegExp(`${FROM}\\.0`));
  await modal.locator('[data-act="add"]').click();
  for (let i = 0; i < 3; i++) { if (await modal.isHidden().catch(() => true)) break; await page.waitForTimeout(2500); if (await modal.isVisible().catch(() => false)) await modal.locator('[data-act="add"]').click().catch(() => {}); }
  await modal.waitFor({ state: 'detached', timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const hostNote = (await root.locator('[data-testid="spoken-status"], [role="status"]').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ');
  note('host status after Add', hostNote);
  const r = await renderFromStep3(page, root, path.join(OUT, 'pick.mp4'), note, OUT, { renderSeconds: '6' });
  await r.approveAndRender();
  const mp4 = path.join(OUT, 'pick.mp4');
  const p = probeFile(mp4);
  const wav = path.join(OUT, 'pick.wav');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', mp4, '-vn', '-ac', '1', '-ar', '16000', wav]);
  const start = firstSoundSec(wav);
  note('export', { video: p.v?.codec_name, audio: p.a?.codec_name, duration: p.duration, firstSoundSec: start });
  const w = whisperFiles(OUT, 'scene-pick', [{ id: 'sp', file: mp4, text: LINE, lang: 'en' }]);
  note('whisper', w);
  expect(start, `the voice starts when the picked layer appears (${FROM} s, plus the voice's own 0.3 s lead)`).toBeGreaterThan(FROM - 0.1);
  expect(start).toBeLessThan(FROM + 1);
  fs.writeFileSync(path.join(EV, 'scene-pick.json'), JSON.stringify({ layers: rows, pickedByHand: pickLabel, shownFromSec: FROM, roomNothingPicked: roomBefore, roomLayerPicked: roomAfter, status, hostNote, exportProbe: { video: p.v?.codec_name, audio: p.a?.codec_name, duration: p.duration }, firstSoundInExportSec: start, whisper: w.map((x) => ({ heard: x.heard, similarity: x.similarity })), hosts: [...net.seen].sort() }, null, 2));
  expectNoPaid(net);
  await ctx.close();
});
