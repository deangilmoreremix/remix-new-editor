// Shared by the Timeline Editor specs (TLN / REN rows). Real clicks on the real editor; no mocks.
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, run, makeTestVideo } from './smart-speech-helpers.js';

export const APP = process.env.APP || 'http://127.0.0.1:3213';

/** An 8 s 1280x720 H.264 video WITH a 330 Hz tone as its own sound (so "original audio" is measurable). */
export function makeToneVideo(dir, seconds = 8) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'source-video.mp4');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=1280x720:rate=24:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=330:sample_rate=48000:duration=${seconds}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file]);
  return file;
}
/** A 6 s music bed: a 880 Hz tone with a slow tremolo (clearly not speech). */
export function makeMusic(dir, seconds = 6) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'music-bed.wav');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=880:sample_rate=48000:duration=${seconds}`, '-af', 'tremolo=f=2:d=0.4,volume=0.5', '-ac', '2', file]);
  return file;
}
export { makeTestVideo, run };

export async function newContext(browser, viewport = { width: 1600, height: 1000 }) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  await disableTours(context);
  return context;
}

/** Opens /?dev#/timeline, starts a project when asked and lands on the EDIT tab. */
export async function openEditor(page, name = 'Timeline editor test') {
  await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill(name);
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
}

/** Uploads a file through the "Add your video" card chooser; it lands in the media pool. */
export async function uploadViaCard(page, file) {
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(file);
  await page.waitForTimeout(5000);
}

/** Drags a media-pool item to the start of a track (by its label, V1 / A1 ...). */
export async function dragAssetToTrack(page, assetText, trackLabel, dx = 160) {
  const asset = page.getByText(assetText, { exact: false }).first();
  const lb = await page.getByText(trackLabel, { exact: true }).first().boundingBox();
  const ab = await asset.boundingBox();
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
  await page.mouse.move(lb.x + dx, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
  await page.waitForTimeout(2500);
}

/** A 8 s two-scene silent video: 4 s of test pattern, a hard cut, 4 s of SMPTE bars. Scene 2 starts at 4.0 s. */
export function makeTwoSceneVideo(dir, withTone = false) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'two-scenes.mp4');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=24:duration=4', '-f', 'lavfi', '-i', 'smptebars=size=1280x720:rate=24:duration=4', ...(withTone ? ['-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000:duration=8'] : []), '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', ...(withTone ? ['-map', '2:a', '-c:a', 'aac'] : ['-an']), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
  return file;
}

/** Waits for the Smart Speech window to hold generated audio (real local voice), failing on a reported error. */
export async function generateInModal(page, modal, line, { provider = 'piper' } = {}) {
  await modal.locator(`[data-provider="${provider}"]`).click().catch(() => {});
  await modal.locator('[data-k="text"]').fill(line);
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); ;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
    await page.waitForTimeout(2000);
  }
}

/** Presses Add (twice when the window asks to confirm a fit warning) and closes the quality dialog if it opens. */
export async function addFromModal(page, modal) {
  await modal.locator('[data-act="add"]').click();
  for (let i = 0; i < 3; i++) {
    if (await modal.isHidden().catch(() => true)) break;
    await page.waitForTimeout(2500);
    if (await modal.isVisible().catch(() => false)) await modal.locator('[data-act="add"]').click().catch(() => {});
  }
  await modal.waitFor({ state: 'detached', timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const qa = page.locator('[role="dialog"]').filter({ hasText: /quality|check/i }).first();
  if (await qa.isVisible().catch(() => false)) await page.keyboard.press('Escape');
}

/** Opens Smart Speech from the Overlays lane button, generates the line and adds it at the playhead. */
export async function addSpeechViaLane(page, line) {
  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await generateInModal(page, modal, line);
  await addFromModal(page, modal);
}

/** The EXPORT tab: renders with the options given and returns the saved MP4. `fast` false forces the full render. */
export async function renderMp4(page, file, { preset = 'draft', fps, fast = false } = {}) {
  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  await page.locator('.export-settings__render-btn').waitFor({ timeout: 30000 });
  const btn = page.locator('.export-settings__render-btn');
  await btn.waitFor({ state: 'visible' });
  for (const t0 = Date.now(); Date.now() - t0 < 30000 && await btn.isDisabled();) await page.waitForTimeout(500);
  await page.waitForTimeout(1500);
  const fastBox = page.locator('[data-testid="export-fast-audio"]');
  if (await fastBox.isVisible().catch(() => false)) { if (fast) await fastBox.check(); else await fastBox.uncheck(); }
  if (preset) await page.locator(`[data-testid="export-preset-${preset}"]`).click().catch(() => {});
  if (fps) await page.locator('[data-testid="export-fps"]').selectOption(String(fps)).catch(() => {});
  const dl = page.waitForEvent('download', { timeout: 15 * 60 * 1000 });
  await btn.click();
  // if nothing downloads for 3 minutes, record what the page shows so a stall can be diagnosed
  const early = await Promise.race([dl.then(() => 'download'), page.waitForTimeout(90000).then(() => 'slow')]);
  if (early === 'slow') {
    const state = await page.evaluate(() => ({ dialogs: [...document.querySelectorAll('[role="dialog"]')].map((d) => (d.innerText || '').slice(0, 300)), text: (document.querySelector('.export-settings')?.innerText || '').slice(0, 200), tail: (document.body.innerText || '').slice(-900) })).catch(() => ({}));
    console.log('[render] no download after 3 min', JSON.stringify(state));
    await page.screenshot({ path: file.replace(/\.mp4$/, '-stalled.png') }).catch(() => {});
  }
  await (await dl).saveAs(file);
  return file;
}
export async function backToEdit(page) { await page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i }).click(); await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 30000 }); }

/** Timeline geometry read from what is drawn: seconds per pixel from a clip of known length. */
export async function clipRect(page, selector) {
  const b = await page.locator(selector).first().boundingBox();
  return b;
}
