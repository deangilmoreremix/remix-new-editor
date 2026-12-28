// tests/e2e/wave8-ripple-layers.spec.js
//
// Finalization Task 03, item 1: a scene extension (freeze / loop) moves a caption, an overlay and a dissolve transition by exactly the extension,
// in the REAL Timeline Editor, and the exported MP4 shows them at the shifted time. Everything is created through the UI:
//   dissolve: trim handles dragged, then "Transition to next clip" > Add transition (clip inspector)
//   caption:  clip inspector > Captions > Import .srt (a real file input) on the clip after the scene
//   overlay:  Add to timeline > a text overlay at the playhead
// then Smart Speech (Piper) on the first scene with "Flexible" length and Hold / Loop, then the real Export tab. ffprobe + frame sampling + OCR of the MP4.
//   W3_SPEC=wave8-ripple node scripts/speech-live/run-locked.mjs <owner> npx playwright test -c playwright.w3.config.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, expectNoPaid, run, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3281';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave8-ripple-layers');
const WORK = process.env.SS_WORK || '/tmp/claude-0/s/371114032132/scratchpad/w8';
const STAGE = Number(process.env.RIPPLE_STAGE || 9);
const LINE = 'Hi Sarah, welcome to Acme Dental. We are a family practice that has cared for this neighborhood for twenty years. Schedule your appointment today and see why our patients keep coming back.';
const CAPTION_TEXT = 'SPEAKEASY';
const OVERLAY_TEXT = 'OVERLAYWORD';
test.setTimeout(60 * 60 * 1000);

const dur = (f, sel) => Number(run('ffprobe', ['-v', 'error', '-select_streams', sel, '-show_entries', 'stream=duration', '-of', 'csv=p=0', f]).trim());
const num = (s) => Number(s);

async function scenario(browser, kind, note) {
  fs.mkdirSync(OUT, { recursive: true });
  const work = path.join(WORK, kind); fs.mkdirSync(work, { recursive: true });
  const mk = (name, src, secs, hz) => { const f = path.join(work, name); run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `${src}=size=1280x720:rate=24:duration=${secs}`, '-f', 'lavfi', '-i', `sine=frequency=${hz}:sample_rate=44100:duration=${secs}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', f]); return f; };
  const srcA = mk('source-video.mp4', 'testsrc', 7, 440);       // 7 s, trimmed to ~3 s at its end
  const srcB = mk('source-video-2.mp4', 'testsrc2', 6, 880);    // 6 s, trimmed at its start
  // a caption file for the clip after the scene: one cue, clip-relative
  const srt = path.join(work, 'captions.srt');
  fs.writeFileSync(srt, `1\n00:00:01,000 --> 00:00:02,500\n${CAPTION_TEXT}\n`);
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  await warmDevServer(context, APP);
  const net = watchNetwork(context);
  context.on('requestfailed', (r) => note('requestfailed', { url: r.url().slice(0, 160), error: r.failure()?.errorText }));
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error' || /\[piper\]/.test(m.text())) note('console.error', m.text().slice(0, 300)); });
  await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Ripple layers test');
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(srcA);
  await page.waitForTimeout(6000);
  const lb = await page.getByText('V1', { exact: true }).first().boundingBox();
  const laneY = lb.y + lb.height / 2;
  const card = (sub) => page.locator('.clip-card', { hasText: sub }).filter({ hasNotText: '(audio)' });
  const dragAsset = async (name, toX) => {
    const ab = await page.getByText(name, { exact: false }).first().boundingBox();
    await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
    await page.mouse.move(toX, laneY, { steps: 15 }); await page.mouse.up();
    await page.waitForTimeout(3000);
  };
  await dragAsset('source-video.mp4', lb.x + 160);
  // slide to 0
  { const c = await card('source-video.mp4').first().boundingBox(); await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down(); await page.mouse.move(c.x + c.width / 2 - 400, c.y + c.height / 2, { steps: 20 }); await page.mouse.up(); await page.waitForTimeout(1500); }
  const read = async (sub) => card(sub).first().evaluate((e) => ({ id: e.getAttribute('data-clip-id'), start: Number(e.getAttribute('data-start')), end: Number(e.getAttribute('data-end')), trimStart: Number(e.getAttribute('data-trim-start')), trimEnd: Number(e.getAttribute('data-trim-end')), w: e.getBoundingClientRect().width }));
  let A = await read('source-video.mp4');
  const pps = A.w / (A.end - A.start);
  // trim A's tail by ~3.8 s and B's head by ~1 s with the real trim handles
  const drag = async (sel, dx) => { const h = await sel.boundingBox(); const x = h.x + h.width / 2, y = h.y + h.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(1200); };
  await drag(card('source-video.mp4').first().locator('.clip-card__trim-handle--right'), -3.8 * pps);
  A = await read('source-video.mp4');
  // the second video through the same media-pool import the button uses
  const b64 = fs.readFileSync(srcB).toString('base64');
  await page.evaluate(async (data) => {
    const bin = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const file = new File([bin], 'source-video-2.mp4', { type: 'video/mp4' });
    await new Promise((resolve) => { window.dispatchEvent(new CustomEvent('remix:import-files', { detail: { files: [file], resolve } })); setTimeout(resolve, 20000); });
  }, b64);
  await page.waitForTimeout(6000);
  const aBox0 = await card('source-video.mp4').first().boundingBox();
  await dragAsset('source-video-2.mp4', aBox0.x + aBox0.width + 40);
  let B = await read('source-video-2.mp4');
  await drag(card('source-video-2.mp4').first().locator('.clip-card__trim-handle--left'), 1.0 * pps);
  B = await read('source-video-2.mp4');
  // butt the second clip against the first: drag its body left by the gap
  { const gap = B.start - A.end; if (Math.abs(gap) > 0.02) { const c = await card('source-video-2.mp4').first().boundingBox(); await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down(); await page.mouse.move(c.x + c.width / 2 - gap * pps, c.y + c.height / 2, { steps: 15 }); await page.mouse.up(); await page.waitForTimeout(1200); B = await read('source-video-2.mp4'); } }
  note(`${kind}: after trims and butting`, { A, B, pps });
  await page.screenshot({ path: path.join(WORK, `${kind}-stage-trim.png`) });
  if (STAGE <= 1) { await context.close(); return null; }
  // dissolve through the clip inspector (open it from the viewer's "Show inspector" button)
  { const si = page.locator('[title="Show inspector"]').first(); if (await si.isVisible().catch(() => false)) await si.click(); }
  await card('source-video.mp4').first().click({ position: { x: 20, y: 10 } });
  await page.waitForTimeout(1000); await page.screenshot({ path: path.join(WORK, kind + '-stage-select.png') });
  const trPanel = page.locator('[data-testid="clip-transition"]');
  await trPanel.waitFor({ timeout: 15000 });
  await trPanel.getByRole('button', { name: 'Add transition' }).click();
  await page.waitForTimeout(1500);
  A = await read('source-video.mp4'); B = await read('source-video-2.mp4');
  const tr = await page.locator('[data-testid="transition-overlay"]').evaluateAll((els) => els.map((e) => ({ type: e.getAttribute('data-transition-type'), a: e.getAttribute('data-clip-a'), b: e.getAttribute('data-clip-b'), dur: Number(e.getAttribute('data-duration')), os: Number(e.getAttribute('data-overlap-start')), oe: Number(e.getAttribute('data-overlap-end')) })));
  note(`${kind}: dissolve added`, { A, B, tr });
  await page.screenshot({ path: path.join(WORK, `${kind}-stage-dissolve.png`) });
  if (STAGE <= 2) { await context.close(); return null; }
  // caption: select the second clip, Captions > Import .srt (the file input behind the button)
  await card('source-video-2.mp4').first().click({ position: { x: 120, y: 10 } });
  await page.waitForTimeout(800);
  const srtInput = page.locator('[data-testid="caption-srt-file"]');
  await srtInput.waitFor({ state: 'attached', timeout: 15000 });
  await srtInput.setInputFiles(srt);
  await page.waitForTimeout(1500);
  const capCues = async () => page.locator('[data-testid="caption-cue"]').evaluateAll((els) => els.map((e) => ({ t: e.textContent, s: Number(e.getAttribute('data-start-ms')), e: Number(e.getAttribute('data-end-ms')) })));
  note(`${kind}: caption cues after import`, await capCues());
  // overlay: move the playhead to 5.0 s (after the scene) by clicking the ruler, then Add to timeline
  const ruler = await page.locator('.timeline-editor__ruler-row').first().boundingBox();
  const zeroX = (await card('source-video.mp4').first().boundingBox()).x; // clip A starts at 0 s
  await page.mouse.click(zeroX + 5.0 * pps, ruler.y + ruler.height / 2);
  await page.waitForTimeout(600);
  await page.locator('[data-testid="overlay-lane"] button[aria-label="Add to timeline"]').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(WORK, `${kind}-stage-addmodal.png`) });
  note(`${kind}: add modal`, await page.locator('[role="dialog"] button').evaluateAll((els) => els.map((e) => (e.textContent || '').trim().slice(0, 40)).filter(Boolean).slice(0, 80)));
  await page.locator('[role="dialog"] button', { hasText: /Overlays & forms/ }).first().click();
  await page.waitForTimeout(1200);
  await page.locator('[role="dialog"] button', { hasText: /Smart Text/ }).first().click();
  await page.waitForTimeout(1500);
  const ov = () => page.locator('[data-testid^="overlay-card-"]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), type: e.getAttribute('data-overlay-type'), s: Number(e.getAttribute('data-overlay-start')), e: Number(e.getAttribute('data-overlay-end')) })));
  note(`${kind}: overlays after add`, await ov());
  await page.screenshot({ path: path.join(WORK, `${kind}-stage-overlay.png`) });
  note(`${kind}: text controls`, await page.getByText('Text', { exact: true }).first().locator('xpath=following::*[self::textarea or self::input or @contenteditable][1]').evaluate((e) => ({ tag: e.tagName, ce: e.getAttribute('contenteditable'), cls: e.className, ph: e.getAttribute('placeholder') })));
  const txt = page.getByText('Text', { exact: true }).first().locator('xpath=following::*[self::textarea or self::input or @contenteditable][1]');
  await txt.fill(OVERLAY_TEXT);
  await page.locator('input[data-help="edit overlay end"]').fill('7');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(1200);
  note(`${kind}: overlay after text and end`, await ov());
  await page.screenshot({ path: path.join(WORK, `${kind}-stage-overlay2.png`) });
  // click empty timeline area? keep selection: unselect overlay by selecting clip A later

  // ── before: what the timeline holds (read from the real UI) ──
  const transitions = () => page.locator('[data-testid="transition-overlay"]').evaluateAll((els) => els.map((e) => ({ type: e.getAttribute('data-transition-type'), a: e.getAttribute('data-clip-a'), b: e.getAttribute('data-clip-b'), dur: Number(e.getAttribute('data-duration')), os: Number(e.getAttribute('data-overlap-start')), oe: Number(e.getAttribute('data-overlap-end')) })));
  const snapshot = async () => ({ A: await read('source-video.mp4'), B: await read('source-video-2.mp4'), caps: await capCues(), ov: await ov(), tr: await transitions() });
  // selecting clip A makes the overlay panel give way to the clip inspector; then Smart Speech targets that scene
  await card('source-video.mp4').first().click({ position: { x: 20, y: 10 } });
  await page.waitForTimeout(800);
  const before = await snapshot();
  note(`${kind}: BEFORE`, before);
  expect(before.caps.length, 'one caption cue').toBe(1);
  expect(before.ov.length, 'one overlay').toBe(1);
  expect(before.tr.length, 'one dissolve').toBe(1);
  expect(before.tr[0].type).toBe('dissolve');
  expect(Math.abs(before.B.start - 2.5)).toBeLessThan(0.02);

  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); ;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) {
      // evidence for a network flake: the same file asked for from the page, and from Node through the same proxy (status and the headers a CORS check needs)
      const U = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.wasm';
      note(`${kind}: piper flake diagnosis, page fetch`, await page.evaluate(async (u) => { try { const r = await fetch(u); return { status: r.status, bytes: (await r.arrayBuffer()).byteLength }; } catch (e) { return { error: String(e) }; } }, U));
      note(`${kind}: piper flake diagnosis, node request`, await context.request.get(U, { headers: { Origin: APP } }).then(async (r) => ({ status: r.status(), acao: r.headers()['access-control-allow-origin'], cache: r.headers()['cache-control'], age: r.headers().age, bytes: (await r.body()).length })).catch((e) => ({ error: String(e).slice(0, 200) })));
      throw new Error('Smart Speech reported: ' + errs.join(' | '));
    }
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
    await page.waitForTimeout(2000);
  }
  await modal.locator('[data-testid="fit-length-mode"]').selectOption('flexible');
  await modal.locator('[data-testid="fit-extend-limit"]').selectOption('10');
  await modal.locator('[data-testid="fit-hold"]').selectOption(kind);
  await page.waitForTimeout(500);
  const status = await modal.locator('[data-fit-status]').innerText();
  note(`${kind}: fit status`, status);
  // The window may ask to confirm (a name that would be cut, the line a little longer than the room, the quality check): answer each, up to 4 presses.
  for (let i = 0; i < 4; i++) {
    await modal.locator('[data-act="add"]').click();
    if (await modal.waitFor({ state: 'detached', timeout: i === 0 ? 90000 : 30000 }).then(() => true).catch(() => false)) break;
    note(`${kind}: Add asked again`, (await modal.locator('.speech-modal__errors').innerText().catch(() => '')).slice(0, 160));
  }
  await page.waitForTimeout(4000);
  const qaDlg = page.locator('[role="dialog"]').filter({ hasText: /quality|check/i }).first();
  if (await qaDlg.isVisible().catch(() => false)) await page.keyboard.press('Escape');
  await page.screenshot({ path: path.join(OUT, `${kind}-timeline-after-add.png`) });
  const addedStatus = await page.locator('[data-status="added"]').first().innerText({ timeout: 3000 }).catch(() => '');
  note(`${kind}: added line`, addedStatus);
  await page.waitForTimeout(6000);

  // ── after: every layer moved by exactly the extension ──
  const after = await snapshot();
  const pieces = await page.locator('.clip-card').evaluateAll((els) => els.map((e) => ({ t: (e.textContent || '').slice(0, 40), s: Number(e.getAttribute('data-start')), e: Number(e.getAttribute('data-end')), id: e.getAttribute('data-clip-id'), tts: e.getAttribute('data-tts') })));
  const scenePieces = pieces.filter((c) => /^source-video\.mp4/.test(c.t) && !/\(audio\)/.test(c.t));
  const sceneEnd = Math.max(...scenePieces.map((c) => c.e));
  const E = Math.round((sceneEnd - before.A.end) * 1000) / 1000;
  note(`${kind}: AFTER`, { E, sceneEnd, after, pieces: pieces.map((p) => `${p.t.slice(0, 22)}|${p.s}-${p.e}${p.tts ? '|tts' : ''}`) });
  expect(E, 'the scene got longer').toBeGreaterThan(2);
  const shift = {
    clipB: Math.round((after.B.start - before.B.start) * 1000) / 1000,
    clipBEnd: Math.round((after.B.end - before.B.end) * 1000) / 1000,
    captionStartMs: after.caps[0].s - before.caps[0].s,
    captionEndMs: after.caps[0].e - before.caps[0].e,
    overlayStart: Math.round((after.ov[0].s - before.ov[0].s) * 1000) / 1000,
    overlayEnd: Math.round((after.ov[0].e - before.ov[0].e) * 1000) / 1000,
    dissolveStart: Math.round((after.tr[0].os - before.tr[0].os) * 1000) / 1000,
    dissolveEnd: Math.round((after.tr[0].oe - before.tr[0].oe) * 1000) / 1000,
  };
  note(`${kind}: shifts vs extension`, { E, ...shift });
  expect(Math.abs(shift.clipB - E), 'the clip after the scene moved by exactly the extension').toBeLessThan(0.02);
  expect(Math.abs(shift.clipBEnd - E)).toBeLessThan(0.02);
  expect(Math.abs(shift.captionStartMs - E * 1000), 'caption start moved by exactly the extension').toBeLessThan(25);
  expect(Math.abs(shift.captionEndMs - E * 1000), 'caption end moved by exactly the extension').toBeLessThan(25);
  expect(Math.abs(shift.overlayStart - E), 'overlay start moved by exactly the extension').toBeLessThan(0.02);
  expect(Math.abs(shift.overlayEnd - E), 'overlay end moved by exactly the extension').toBeLessThan(0.02);
  expect(after.tr.length, 'the dissolve is still there').toBe(1);
  expect(after.tr[0].b, 'and still leads into the same clip').toBe(before.tr[0].b);
  expect(after.tr[0].a, 'but now leaves from the held / looped end of the scene, not the original piece').not.toBe(before.tr[0].a);
  expect(Math.abs(shift.dissolveStart - E), 'the overlap moved by exactly the extension').toBeLessThan(0.02);
  expect(Math.abs(after.tr[0].oe - sceneEnd), 'and it ends where the held / looped scene ends').toBeLessThan(0.02);
  expect(Math.abs(after.tr[0].oe - after.tr[0].os - before.tr[0].dur), 'with the same length').toBeLessThan(0.02);

  // ── export through the real Export tab ──
  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  await page.locator('.export-settings__render-btn').waitFor({ timeout: 30000 });
  await expect(page.locator('.export-settings__render-btn')).toBeEnabled({ timeout: 30000 });
  await page.waitForTimeout(2500);
  const fast = page.locator('[data-testid="export-fast-audio"]');
  if (await fast.isVisible().catch(() => false) && await fast.isChecked().catch(() => false)) await fast.uncheck();
  await page.locator('[data-testid="export-preset-draft"]').click().catch(() => {});
  const dl = page.waitForEvent('download', { timeout: 6 * 60 * 1000 });
  dl.catch(() => {});
  await page.locator('.export-settings__render-btn').click();
  await page.waitForTimeout(45000);
  await page.screenshot({ path: path.join(WORK, `${kind}-export-45s.png`), fullPage: true });
  { const body = await page.locator('body').innerText(); const i = body.indexOf('Failed'); note(`${kind}: export panel`, i >= 0 ? body.slice(i, i + 1800) : body.slice(-600)); }
  const mp4 = path.join(OUT, `${kind}.mp4`); await (await dl).saveAs(mp4);
  const verdict = expectNoPaid(net);
  note(`${kind}: paid-request check`, { captured: verdict.total, hosts: verdict.hosts, paid: verdict.paid });
  await context.close();
  return { mp4, work, before, after, E, sceneEnd, shift };
}

const frameAt = (video, t, out) => { run('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.max(0, t).toFixed(3)), '-i', video, '-frames:v', '1', out]); return out; };
const ssimOf = (a, b) => Number(run('bash', ['-c', `ffmpeg -v info -i "${a}" -i "${b}" -lavfi ssim -f null - 2>&1 | grep -o "All:[0-9.]*" | tail -1`]).trim().replace('All:', ''));
const LANG_DIR = process.env.LANG_DIR || '/tmp/c2/lang';

test('Timeline Editor: a scene extension moves caption, overlay and dissolve by exactly the extension, and the exported MP4 shows them there', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[w8] ${k}`, v === undefined ? '' : JSON.stringify(v).slice(0, 700)); };
  const results = {};
  for (const kind of (process.env.SS_KINDS || 'freeze,loop').split(',')) {
    const r = await scenario(browser, kind, note);
    const { mp4, work, before, after, E, sceneEnd } = r;
    const v = dur(mp4, 'v:0'), a = dur(mp4, 'a:0');
    const expectedEnd = Math.max(after.B.end, after.ov[0].e, sceneEnd);
    note(`${kind}: exported`, { videoSec: v, audioSec: a, expectedEnd });
    expect(Math.abs(v - expectedEnd), 'export length = the last layer end').toBeLessThan(0.6);
    expect(Math.abs(v - a), 'video and audio lengths match').toBeLessThan(0.6);
    const capS = after.caps[0].s / 1000, capE = after.caps[0].e / 1000;
    const ovS = after.ov[0].s, ovE = after.ov[0].e;
    const oldCap = (before.caps[0].s + before.caps[0].e) / 2000, oldOv = (before.ov[0].s + before.ov[0].e) / 2;
    const probes = [
      ['caption-inside', capS + 0.6], ['caption-before-shifted-start', capS - 0.4], ['caption-after-shifted-end', capE + 0.4], ['caption-at-OLD-time', oldCap],
      ['overlay-inside', ovS + 0.8], ['overlay-before-shifted-start', ovS - 0.5], ['overlay-at-OLD-time', oldOv],
    ];
    // the test pattern is busy, so the overlay's white text is isolated first: the centre band, pixels brighter than 235 become black on white
    const isolate = (src, out) => { run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-vf', 'crop=iw*0.6:ih*0.3:iw*0.2:ih*0.35,format=gray,lutyuv=y=if(gt(val\\,235)\\,0\\,255),scale=iw*2:ih*2', out]); return out; };
    const files = probes.map(([n, t]) => { const f = frameAt(mp4, Math.min(t, v - 0.1), path.join(work, `${kind}-${n}.png`)); return n.startsWith('overlay') ? isolate(f, path.join(work, `${kind}-${n}-iso.png`)) : f; });
    const ocr = JSON.parse(run('node', ['scripts/speech-live/ocr-frames.mjs', LANG_DIR, path.join(OUT, `${kind}-ocr.json`), ...files]));
    const textAt = Object.fromEntries(probes.map(([n, t], i) => [n, { t: Number(t.toFixed(2)), text: ocr[i].text }]));
    note(`${kind}: OCR at probe times`, textAt);
    const has = (n, w) => new RegExp(w, 'i').test(textAt[n].text.replace(/[^A-Za-z]/g, ''));
    expect(has('caption-inside', 'SPEAKEASY'), 'caption visible at its shifted time').toBe(true);
    expect(has('caption-before-shifted-start', 'SPEAKEASY'), 'not before its shifted start').toBe(false);
    expect(has('caption-after-shifted-end', 'SPEAKEASY'), 'gone after its shifted end').toBe(false);
    expect(has('caption-at-OLD-time', 'SPEAKEASY'), 'not at the unshifted time').toBe(false);
    expect(has('overlay-inside', 'OVERLAYWORD'), 'overlay visible at its shifted time').toBe(true);
    expect(has('overlay-before-shifted-start', 'OVERLAYWORD'), 'not before its shifted start').toBe(false);
    expect(has('overlay-at-OLD-time', 'OVERLAYWORD'), 'not at the unshifted time').toBe(false);
    // dissolve: inside the overlap the picture goes gradually from the held / looped scene to the next clip (a hard cut would be all of one or the other)
    const os = after.tr[0].os, oe = after.tr[0].oe;
    const dsamples = [0.06, 0.25, 0.44].map((f) => frameAt(mp4, os + f, path.join(work, `${kind}-dissolve-${f}.png`)));
    const held = frameAt(mp4, os - 0.25, path.join(work, `${kind}-dissolve-held.png`));
    const intoB = frameAt(mp4, oe + 0.25, path.join(work, `${kind}-dissolve-intoB.png`));
    const toHeld = dsamples.map((f) => ssimOf(f, held)), toB = dsamples.map((f) => ssimOf(f, intoB));
    results[kind] = { E, shift: r.shift, videoSec: v, audioSec: a, expectedEnd, ocr: textAt, dissolve: { os, oe, ssimToScene: toHeld, ssimToNextClip: toB } };
    note(`${kind}: dissolve frames`, results[kind].dissolve);
    expect(toHeld[0], 'early in the overlap the picture is still mostly the scene').toBeGreaterThan(toHeld[2] + 0.05);
    expect(toB[2], 'late in the overlap it is mostly the next clip').toBeGreaterThan(toB[0] + 0.05);
    for (const [n, f] of [['dissolve-early', dsamples[0]], ['dissolve-mid', dsamples[1]], ['dissolve-late', dsamples[2]]]) fs.copyFileSync(f, path.join(OUT, `${kind}-${n}.png`));
    for (const [n] of probes) fs.copyFileSync(path.join(work, `${kind}-${n}.png`), path.join(OUT, `${kind}-${n}.png`));
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results, log }, null, 2));
});
