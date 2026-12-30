// tests/e2e/smart-speech-w3-fit-timeline.spec.js
//
// FIT rows in the REAL Timeline Editor, real Chromium, real Piper voice (nothing mocked). One line whose audio overruns its scene is added to a
// scene of its own in each case; the audio the editor kept is ffprobed and compared with the scene it went into.
//   FIT-014 fixed speech duration (saved audio is the length asked for), FIT-010 closing fade shortened, FIT-009 approved picture,
//   FIT-033 fit after insertion (the status line the editor writes from the placed clip), FIT-015 scene lock, FIT-016 max speed (select varied),
//   FIT-025 manual speed override, FIT-029 selected clip, FIT-030 playhead, FIT-032 fit before insertion (headline for each state).
//   node scripts/speech-live/run-locked.mjs modes npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-w3-fit-timeline.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';
import { openEditor, run } from './tln-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3421';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/modes/fit-timeline');
test.setTimeout(75 * 60 * 1000);

const LINE = 'Welcome to Acme Dental. We have cared for local families for more than twenty years, and we would love to see you this week for a free whitening consultation.';

async function importFile(page, file, mime = 'video/mp4') {
  const card = page.getByText('Add your video', { exact: true }).first();
  if (await card.isVisible({ timeout: 2500 }).catch(() => false)) {
    const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
    await card.click(); await (await chooser).setFiles(file);
  } else {
    await page.locator('button[title^="Add video"]').first().click();
    await page.locator('[data-testid="add-video-file"]').setInputFiles(file);
    await page.waitForTimeout(2500);
    await page.locator('[role="dialog"][aria-label="Add video"] button[aria-label="Close"]').click({ timeout: 5000 }).catch(() => {});
  }
  await page.waitForTimeout(5000);
}
const probeSec = (f) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim());

const ONLY = process.env.ONLY || '';
const want = (k) => !ONLY || ONLY.split(',').includes(k);
test('FIT: a real line that overruns its scene, fitted five ways in the real Timeline Editor', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const results = { line: LINE, scenarios: {} };
  const note = (k, v) => console.log('[fit]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500));
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  await ctx.addInitScript(() => {
    window.__audioBlobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { const u = orig(b); if (b && b.size > 2000 && (/audio|wav|octet/.test(b.type || '') || !b.type)) window.__audioBlobs.push({ blob: b, type: b.type, size: b.size, at: Date.now() }); return u; };
  });
  // Hugging Face answers 429 when many runs share one address: retry with a pause, and keep what was fetched on disk so the next run does not ask again
  const cacheDir = process.env.HF_CACHE || '/tmp/claude-0/s/371114032132/scratchpad/modes/hfcache'; fs.mkdirSync(cacheDir, { recursive: true });
  await ctx.route(/huggingface\.co|cdn-lfs/, async (route) => {
    const u = route.request().url(); const f = path.join(cacheDir, Buffer.from(u).toString('base64url').slice(-120));
    console.log('[hf]', u.slice(0, 160), fs.existsSync(f + '.body') ? 'cached' : 'fetching');
    if (fs.existsSync(f + '.body')) { const meta = JSON.parse(fs.readFileSync(f + '.meta', 'utf8')); return route.fulfill({ status: 200, headers: meta.headers, body: fs.readFileSync(f + '.body') }); }
    for (let i = 0; i < 12; i++) {
      const r = await route.fetch({ timeout: 300000 }).catch(() => null);
      if (r && r.status() === 200) { const body = await r.body(); fs.writeFileSync(f + '.body', body); fs.writeFileSync(f + '.meta', JSON.stringify({ headers: r.headers() })); return route.fulfill({ response: r, body }); }
      await new Promise((res) => setTimeout(res, 15000 + i * 10000));
    }
    return route.continue();
  });
  const net = watchNetwork(ctx);
  const page = await ctx.newPage(); watchPage(page, note);
  // the Piper voice download is accepted; the optional word-timing recogniser download (80 MB) is declined: the window then says the timing is estimated and nothing is trimmed by it
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => { const m = d.message(); note('dialog', m.slice(0, 110)); return /Piper|voice/i.test(m) && !/time the words|recogniser/i.test(m) ? d.accept() : d.dismiss(); });
  await openEditor(page, 'FIT timeline');

  // an empty timeline for a scenario of its own (the earlier scenes would push the drop point off screen): forget the stored project, then open the editor again
  const resetEditor = async () => {
    await page.evaluate(async () => { try { localStorage.clear(); } catch {} const dbs = (await indexedDB.databases?.()) || []; await Promise.all(dbs.map((d) => new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); }))); }).catch(() => {});
    await openEditor(page, 'FIT timeline');
  };
  const saveLastBlob = async (name, fromIndex) => {
    const b64 = await page.evaluate(async (i) => { const x = window.__audioBlobs.slice(i).pop(); if (!x) return null; const u = new Uint8Array(await x.blob.arrayBuffer()); let s = ''; for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode(...u.subarray(k, k + 0x8000)); return btoa(s); }, fromIndex);
    if (!b64) return null;
    const f = path.join(OUT, `${name}.wav`); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return f;
  };
  const saveAllBlobs = async (name, fromIndex) => {
    const arr = await page.evaluate(async (i) => Promise.all(window.__audioBlobs.slice(i).map(async (x) => { const u = new Uint8Array(await x.blob.arrayBuffer()); let s = ''; for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode(...u.subarray(k, k + 0x8000)); return btoa(s); })), fromIndex);
    return arr.map((b64, k) => { const f = path.join(OUT, `${name}-blob${k}.wav`); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return { file: path.basename(f), sec: probeSec(f) }; });
  };
  const blobCount = () => page.evaluate(() => window.__audioBlobs.length);
  const openWindow = async () => {
    await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
    const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    return modal;
  };
  const generate = async (modal, text = LINE) => {
    await modal.locator('[data-k="text"]').fill(text);
    await modal.locator('[data-act="preview"]').click();
    for (const t0 = Date.now(); ;) {
      if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) throw new Error('window: ' + errs.join(' | '));
      if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
      await page.waitForTimeout(1500);
    }
    return modal.locator('audio.speech-modal__audio').evaluate((el) => new Promise((res) => { if (el.duration && isFinite(el.duration)) res(el.duration); else el.addEventListener('loadedmetadata', () => res(el.duration), { once: true }); }));
  };
  const headline = (modal) => modal.locator('[data-fit-status]').first().innerText().then((t) => t.replace(/\s+/g, ' ')).catch(() => '');
  const panel = (modal) => modal.locator('[data-fit-panel]').innerText().then((t) => t.replace(/\s+/g, ' ').slice(0, 3000)).catch(() => '');
  const fit = (modal, key, v) => modal.locator(`[data-fit="${key}"]`).selectOption(String(v));
  const pressAdd = async (modal) => {
    await modal.locator('[data-act="add"]').click();
    const t0 = Date.now(); let presses = 1;
    // the first Add measures the words (a one-time recogniser download the dialog accepted), then fits, then places: it can take minutes; "Press Add again" asks for a second press
    for (;;) {
      if (await modal.isHidden().catch(() => true)) break;
      const errs = (await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => [])).join(' | ');
      if (/Add again/.test(errs) && presses < 4) { note('window asked', errs.slice(0, 200)); presses++; await modal.locator('[data-act="add"]').click().catch(() => {}); }
      if (Date.now() - t0 > 12 * 60 * 1000) throw new Error('Add did not finish: ' + errs);
      await page.waitForTimeout(2000);
    }
    await page.waitForTimeout(2500);
    const qa = page.locator('[data-testid="timeline-qa"]');
    if (await qa.isVisible({ timeout: 3000 }).catch(() => false)) {
      note('quality check', (await qa.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500));
      await page.keyboard.press('Escape'); await page.waitForTimeout(500);
      if (await qa.isVisible().catch(() => false)) await qa.getByRole('button', { name: /close|dismiss|done|ok|later|skip/i }).first().click().catch(() => {});
      await qa.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    }
  };
  const cards = () => page.locator('.clip-card').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-clip-id'), name: (e.innerText || '').replace(/\s+/g, ' ').slice(0, 60), start: Number(e.getAttribute('data-start')), end: Number(e.getAttribute('data-end')), tts: e.getAttribute('data-tts') === 'true', locked: e.getAttribute('data-scene-locked') === 'true' })));
  const status = (k) => page.locator(`[data-status="${k}"]`).first().innerText().catch(() => '');
  let sceneNo = 0;
  const addScene = async (sec, withFade = 0) => {
    sceneNo++;
    const name = `scene${sceneNo}.mp4`;
    const f = path.join(OUT, name);
    run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=1280x720:rate=24:duration=${sec}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', f]);
    await importFile(page, f);
    const lb = await page.getByText('V1', { exact: true }).first().boundingBox();
    const clipsBefore = (await cards()).filter((c) => !c.tts);
    const endX = clipsBefore.length ? await page.locator('.clip-card').filter({ hasNotText: 'Speech' }).last().boundingBox().then((b) => b.x + b.width + 30) : lb.x + 160;
    for (let attempt = 0; attempt < 3; attempt++) {
      const item = page.getByText(name, { exact: false }).first();
      await item.scrollIntoViewIfNeeded().catch(() => {});
      const ab = await item.boundingBox();
      await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
      await page.mouse.move(endX, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
      await page.waitForTimeout(3000);
      if (await page.locator('.clip-card', { hasText: name }).filter({ hasNotText: '(audio)' }).count()) break;
      note('drag retry', { attempt, ab, endX });
    }
    const card = page.locator('.clip-card', { hasText: name }).filter({ hasNotText: '(audio)' }).first();
    await card.click({ position: { x: 24, y: 10 } });
    await page.waitForTimeout(800);
    if (withFade) {
      const si = page.locator('[title="Show inspector"]').first(); if (await si.isVisible().catch(() => false)) await si.click();
      const slider = page.locator('[data-testid="clip-fadeOut"]'); await slider.waitFor({ timeout: 15000 });
      await slider.fill(String(withFade)); await page.waitForTimeout(600);
      note('fade out set', await page.locator('.clip-properties-panel__value').allInnerTexts());
    }
    const info = await card.evaluate((e) => ({ id: e.getAttribute('data-clip-id'), start: Number(e.getAttribute('data-start')), end: Number(e.getAttribute('data-end')) }));
    return { name, ...info, card };
  };

  // 0. how long the real Piper line is (the same line, same voice, speed 1): everything below is sized from this measurement
  let modal = await openWindow();
  const L = await generate(modal);
  results.naturalSec = L;
  note('natural length of the line (s)', L);
  await page.keyboard.press('Escape'); await modal.locator('.speech-modal__close, [data-act="close"]').first().click({ timeout: 3000 }).catch(() => {});
  await modal.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  expect(L).toBeGreaterThan(6);

  // ---- S1  FIT-014 fixed speech duration + FIT-029 selected clip + FIT-032 headline ----------------------------------------------------
  if (want('S1')) {
    const sc = await addScene(Math.ceil(L + 4));
    const b0 = await blobCount();
    modal = await openWindow();
    await generate(modal);
    const wantSec = Math.round((L / 1.2) * 10) / 10;
    const before = await panel(modal);
    results.scenarios.S1 = { sceneSec: sc.end - sc.start, selectedClipPanelBefore: before, headlineBefore: await headline(modal) };
    expect(before, 'FIT-029: the selected clip is the room').toMatch(/selected (clip|\d+ clips)/);
    await modal.locator('[data-fit="fixedSpeechSec"]').fill(String(wantSec)); await modal.locator('[data-fit="fixedSpeechSec"]').press('Tab');
    await page.waitForTimeout(500);
    results.scenarios.S1.headlineFixed = await headline(modal);
    await page.screenshot({ path: path.join(OUT, 's1-fixed-speech.png') });
    expect(results.scenarios.S1.headlineFixed).toMatch(/exactly/);
    await pressAdd(modal);
    const blobs1 = await saveAllBlobs('s1', b0); note('S1 blobs', blobs1);
    const wav = await saveLastBlob('s1-fixed-speech', b0);
    const got = probeSec(wav);
    note('S1 clips', (await cards()).filter((c) => c.tts));
    const cs = (await cards()).filter((c) => c.tts);
    results.scenarios.S1 = { ...results.scenarios.S1, requestedSec: wantSec, savedAudioSec: got, clips: cs.map((c) => ({ name: c.name, durSec: +(c.end - c.start).toFixed(3) })), status: await status('added') };
    note('S1', results.scenarios.S1);
    expect(Math.abs(got - wantSec), `saved audio ${got} s vs requested ${wantSec} s`).toBeLessThan(0.15);
  }

  // ---- S2  FIT-010 closing fade shortened + FIT-033 fit after insertion -----------------------------------------------------------------
  if (want('S2')) {
    const fade = 1.5, sceneSec = Math.round((L + 0.6) * 10) / 10;
    const sc = await addScene(sceneSec, fade);
    const b0 = await blobCount();
    modal = await openWindow();
    await generate(modal);
    const room = await panel(modal);
    expect(room).toMatch(/closing fade out|End the line before the closing/);
    results.scenarios.S2 = { sceneSec: sc.end - sc.start, fadeSec: fade, panelBefore: room };
    await fit(modal, 'maxSpeedUp', 1); await fit(modal, 'maxStretch', 1); // so only the closing fade can give the room
    const tick = modal.locator('[data-fit="clearTransitions"]'); await tick.check();
    await page.waitForTimeout(500);
    results.scenarios.S2.headline = await headline(modal);
    note('S2 headline', results.scenarios.S2.headline);
    await page.screenshot({ path: path.join(OUT, 's2-transition.png') });
    expect(results.scenarios.S2.headline).toMatch(/Closing transition shortened/);
    await pressAdd(modal);
    const wav = await saveLastBlob('s2-transition', b0);
    const got = probeSec(wav);
    const placed = (await cards()).filter((c) => c.tts).pop();
    results.scenarios.S2 = { ...results.scenarios.S2, savedAudioSec: got, lineStart: placed.start, lineEnd: placed.end, sceneEnd: sc.end, afterInsert: await status('added') };
    await page.locator('.clip-card', { hasText: sc.name }).filter({ hasNotText: '(audio)' }).first().click({ position: { x: 24, y: 10 } });
    await page.waitForTimeout(600);
    results.scenarios.S2.fadeAfterText = (await page.locator('[data-testid="clip-fadeOut"]').locator('xpath=following-sibling::span').first().innerText().catch(() => '')).trim();
    note('S2', results.scenarios.S2);
    expect(results.scenarios.S2.afterInsert).toMatch(/After adding: the line ends at/);
    expect(placed.end, 'the line ends before the scene does').toBeLessThanOrEqual(sc.end + 0.05);
    expect(parseFloat(results.scenarios.S2.fadeAfterText), 'the fade was shortened, not removed').toBeGreaterThan(0.15);
    expect(parseFloat(results.scenarios.S2.fadeAfterText)).toBeLessThan(fade - 0.2);
  }

  // ---- S3  FIT-009 approved picture covers the extra seconds -------------------------------------------------------------------------------
  if (want('S3')) {
    await resetEditor(); sceneNo = 0;
    const pic = path.join(OUT, 'approved-logo.png');
    run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x1e6fd9:s=640x360:d=1', '-frames:v', '1', pic]);
    await importFile(page, pic, 'image/png');
    const sceneSec = Math.max(3, Math.floor(L - 3));
    const sc = await addScene(sceneSec);
    const b0 = await blobCount();
    modal = await openWindow();
    await generate(modal);
    await fit(modal, 'lengthMode', 'flexible');
    await fit(modal, 'allowExtend', 10).catch(() => modal.locator('[data-k="allowExtend"]').selectOption('10'));
    await fit(modal, 'maxSpeedUp', 1); await fit(modal, 'maxStretch', 1); // no speed-up or slow-down: the picture is the only thing left that can cover the extra time
    const opts = await modal.locator('[data-fit="imageryId"] option').allInnerTexts();
    results.scenarios.S3 = { sceneSec: sc.end - sc.start, imageryOptions: opts };
    expect(opts.some((o) => /approved-logo/.test(o))).toBe(true);
    // before it is picked, nothing is shown that the person did not approve
    results.scenarios.S3.headlineNoPicture = await headline(modal);
    await modal.locator('[data-fit="imageryId"]').selectOption({ label: opts.find((o) => /approved-logo/.test(o)) });
    await page.waitForTimeout(500);
    results.scenarios.S3.headlinePicture = await headline(modal);
    await page.screenshot({ path: path.join(OUT, 's3-imagery.png') });
    expect(results.scenarios.S3.headlinePicture).toMatch(/Approved picture shown/);
    await pressAdd(modal);
    const wav = await saveLastBlob('s3-imagery', b0);
    const got = probeSec(wav);
    const all = await cards();
    const pics = all.filter((c) => /approved picture/i.test(c.name));
    const line = all.filter((c) => c.tts).pop();
    results.scenarios.S3 = { ...results.scenarios.S3, savedAudioSec: got, sceneEnd: sc.end, pictureClips: pics.map((c) => ({ start: c.start, end: c.end })), lineEnd: line.end, afterInsert: await status('added') };
    note('S3', results.scenarios.S3);
    expect(pics.length, 'the approved picture is a clip on the timeline').toBeGreaterThan(0);
    expect(pics[0].start).toBeGreaterThanOrEqual(sc.end - 0.1);
    expect(Math.max(...pics.map((c) => c.end)), 'the picture covers the line to its end').toBeGreaterThanOrEqual(line.end - 0.1);
  }

  // ---- S4  FIT-015 lock, FIT-016 max speed (varied), FIT-025 manual speed, FIT-030 playhead, FIT-032 states ---------------------------------------
  if (want('S4')) {
    await resetEditor(); sceneNo = 0;
    const sceneSec = Math.floor(L - 1);
    const sc = await addScene(sceneSec);
    const b0 = await blobCount();
    modal = await openWindow();
    await generate(modal);
    const states = {};
    await fit(modal, 'maxSpeedUp', 1); states.neverSpeedUp = await headline(modal);
    await fit(modal, 'maxSpeedUp', 1.1); states.max110 = await headline(modal);
    await fit(modal, 'maxSpeedUp', 1.4); states.max140 = await headline(modal);
    await fit(modal, 'maxSpeedUp', 1.25); states.max125 = await headline(modal);
    await modal.locator('[data-fit="sceneLock"]').check(); states.locked = await headline(modal);
    // a locked scene may still be fitted by speeding up; with no speed-up and no stretch left there is nothing that may change, so it asks for a decision
    await fit(modal, 'maxSpeedUp', 1); await fit(modal, 'maxStretch', 1); states.lockedNoRoom = await headline(modal);
    await modal.locator('[data-fit="sceneLock"]').uncheck();
    await fit(modal, 'maxSpeedUp', 1.25); await fit(modal, 'maxStretch', 1.25).catch(() => {});
    await fit(modal, 'manualRate', 1.2); states.manual120 = await headline(modal);
    results.scenarios.S4 = { sceneSec: sc.end - sc.start, states };
    note('S4 states', states);
    await page.screenshot({ path: path.join(OUT, 's4-controls.png') });
    expect(states.neverSpeedUp).not.toMatch(/Sped up/);
    expect(states.max110).toMatch(/Sped up 1\.10/);
    expect(states.max140).toMatch(/Sped up 1\.1[5-7]/);
    expect(states.locked).toMatch(/Fitted/); expect(states.locked).not.toMatch(/extended/);
    expect(states.lockedNoRoom).toMatch(/Needs review/);
    expect(states.manual120).toMatch(/your setting/);
    expect(states.max140).toMatch(/Fitted|Fits/);
    await pressAdd(modal);
    const wav = await saveLastBlob('s4-manual-speed', b0);
    const got = probeSec(wav);
    results.scenarios.S4.savedAudioSec = got; results.scenarios.S4.expectedAround = L / 1.2;
    note('S4 saved', got);
    expect(got, 'manual 1.2x speed made the saved audio shorter than natural').toBeLessThan(L - 0.8);
    expect(Math.abs(got - L / 1.2)).toBeLessThan(0.9);
  }

  // ---- S5  FIT-030 playhead: nothing selected, click the ruler ---------------------------------------------------------------------------------
  if (want('S5')) {
    await resetEditor(); sceneNo = 0;
    const sc = await addScene(14);
    // nothing selected: click an empty spot of the timeline, then the ruler a third of the way along the video
    const cb0 = await sc.card.boundingBox();
    await page.mouse.click(Math.min(cb0.x + cb0.width + 40, 1500), cb0.y + cb0.height / 2); // empty track space: deselects
    await page.waitForTimeout(500);
    const stillSelected = await page.locator('.clip-card--selected').count();
    note('S5 selected clips after the empty click', stillSelected);
    expect(stillSelected, 'nothing is selected').toBe(0);
    const ruler = await page.locator('.timeline-editor__ruler-row').first().boundingBox();
    const cb = await sc.card.boundingBox();
    await page.mouse.click(cb.x + cb.width * 0.35, ruler.y + ruler.height / 2);
    await page.waitForTimeout(600);
    modal = await openWindow();
    await modal.locator('[data-k="text"]').fill('Short test line.');
    await modal.locator('[data-act="preview"]').click();
    for (const t0 = Date.now(); Date.now() - t0 < 600000;) { if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break; await page.waitForTimeout(1500); }
    const text = await panel(modal);
    const label = (text.match(/from the playhead \(([\d.]+) s\) to the end of the video/) || [])[0] || null;
    const at = Number((text.match(/from the playhead \(([\d.]+) s\)/) || [])[1]);
    const room = Number((text.match(/Fit to the scene ([\d.]+) s of room/) || [])[1]);
    results.scenarios.S5 = { sceneEnd: sc.end, playheadSec: at, roomSec: room, label, panel: text.slice(0, 300) };
    note('S5', results.scenarios.S5);
    await page.screenshot({ path: path.join(OUT, 's5-playhead.png') });
    expect(label, 'the window measures from the playhead when nothing is selected').not.toBeNull();
    expect(at).toBeGreaterThan(1); expect(at).toBeLessThan(sc.end - 1);
    expect(Math.abs(room - (sc.end - at)), 'room is the playhead to the end of the video').toBeLessThan(0.15);
  }

  results.network = expectNoPaid(net);
  fs.writeFileSync(path.join(OUT, `fit-timeline-results${process.env.ONLY ? '-' + process.env.ONLY.replace(/,/g, '') : ''}.json`), JSON.stringify(results, null, 2));
});
