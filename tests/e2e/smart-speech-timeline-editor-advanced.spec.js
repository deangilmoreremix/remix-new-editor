// tests/e2e/smart-speech-timeline-editor-advanced.spec.js
//
// Advanced mode of the Timeline Editor, driven with the real mouse and keyboard, and read back from the exported MP4:
// TLN-009..012 tracks, TLN-018 waveform, TLN-019 zoom, TLN-020 scrubbing, TLN-022/023 word and phrase markers, TLN-024 dragging, TLN-025 trimming,
// TLN-026 splitting, TLN-027 snapping, TLN-028/029 undo and redo, TLN-030 scene locking, TLN-031 track locking, TLN-032 regenerate selected narration,
// TLN-033 preview scene, TLN-034 preview composition.
//   node scripts/speech-live/run-locked.mjs c2-tln npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-timeline-editor-advanced.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { watchNetwork, warmDevServer, watchPage, run } from './smart-speech-helpers.js';
import { soundSpan } from '../../scripts/speech-live/audioPlacementCheck.mjs';
import { APP, newContext, openEditor, uploadViaCard, dragAssetToTrack, makeToneVideo, addSpeechViaLane, generateInModal, addFromModal, renderMp4, backToEdit } from './tln-helpers.js';

const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/timeline-editor-advanced');
const EVID = process.env.SS_EVIDENCE || '';
const LINE_A = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
const LINE_B = 'Welcome back. Your free dental checkup is ready, so call us now.';
test.setTimeout(75 * 60 * 1000);

const toneDb = (file, t0, t1) => {
  const out = (() => { try { return run('sh', ['-c', `ffmpeg -hide_banner -ss ${t0} -t ${t1 - t0} -i ${JSON.stringify(file)} -vn -af "bandpass=f=330:width_type=h:w=40,volumedetect" -f null - 2>&1`]); } catch (e) { return String(e.stdout || ''); } })();
  const m = /mean_volume: (-?[\d.]+) dB/.exec(out); return m ? Number(m[1]) : -91;
};

test('Advanced mode: tracks, waveform, zoom, scrubbing, markers, snapping, drag, trim, split, undo/redo, locks, regenerate, previews, MP4', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const results = {};
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[adv] ${k}`, v === undefined ? '' : JSON.stringify(v).slice(0, 600)); };
  const source = makeToneVideo(OUT);
  const refTone = toneDb(source, 1, 5);
  note('reference tone level in the source video (330 Hz band)', refTone);
  expect(refTone).toBeGreaterThan(-40);
  const context = await newContext(browser);
  await warmDevServer(context, APP);
  const { paid } = watchNetwork(context);
  const page = await context.newPage();
  watchPage(page, note);
  await openEditor(page, 'Advanced timeline test');
  await uploadViaCard(page, source);
  await dragAssetToTrack(page, 'source-video.mp4', 'V1');

  // ── helpers over what is drawn ──
  const rowOf = (label) => page.locator('.track-row').filter({ has: page.locator('.track-row__label-text', { hasText: new RegExp(`^${label}$`) }) }).first();
  const laneX = async () => (await page.locator('.track-row__clips').first().boundingBox()).x;
  const v1Cards = () => rowOf('V1').locator('.clip-card');
  const pps = async () => { const ws = await v1Cards().evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width)); return ws.reduce((a, b) => a + b, 0) / 8; };
  const speechCards = () => page.locator('.clip-card[data-tts="true"]');
  const geom = async (loc) => { const lx = await laneX(), k = await pps(); return (await loc.evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { id: e.getAttribute('data-clip-id'), x: b.x, w: b.width, y: b.y, h: b.height, st: Number(e.getAttribute('data-start')) }; }))).map((g) => ({ ...g, start: g.st, end: g.st + g.w / k, px: (g.x - lx) / k })); };
  const playhead = async () => { const t = await page.locator('.timeline-viewer__timecode--current').innerText(); const [h, m, s, f] = t.split(':').map(Number); return h * 3600 + m * 60 + s + f / 24; };
  const secToX = async (sec) => (await laneX()) + sec * (await pps());
  const dragBy = async (loc, dxSec, { grab = 0.5 } = {}) => { const b = await loc.boundingBox(); const k = await pps(); const x0 = b.x + b.width * grab, y0 = b.y + b.height * 0.28; await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x0 + dxSec * k / 2, y0, { steps: 6 }); await page.mouse.move(x0 + dxSec * k, y0, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(700); };
  const shot = (n) => page.screenshot({ path: path.join(OUT, n) });

  // ── TLN-009 / TLN-011: the picture on V1 and its own sound on A1 ──
  await expect(v1Cards().first()).toBeVisible({ timeout: 30000 });
  await expect(rowOf('A1').locator('.clip-card').first()).toBeVisible();
  const a1Name = await rowOf('A1').locator('.clip-card').first().innerText();
  note('V1 / A1', { v1: await geom(v1Cards()), a1: a1Name.replace(/\s+/g, ' ') });
  results['TLN-009'] = { v1Clips: (await geom(v1Cards())).length, startSec: (await geom(v1Cards()))[0].start };
  results['TLN-011'] = { originalAudioClip: a1Name.replace(/\s+/g, ' ').trim() };
  expect(a1Name).toMatch(/audio/i);

  // ── a first narration at 0 (Smart Speech lane button, real Piper) ──
  await addSpeechViaLane(page, LINE_A);
  await expect(speechCards().first()).toBeVisible({ timeout: 30000 });
  const trackLabels = await page.locator('.track-row__label-text').allInnerTexts();
  note('track labels', trackLabels);
  results['TLN-010'] = { trackLabels, speechTrack: 'Smart Speech' };
  expect(trackLabels).toContain('Smart Speech');

  // ── TLN-032 Regenerate selected narration: replace the line in place ──
  await test.step('regenerate selected narration', async () => {
    const before = (await geom(speechCards()))[0];
    await speechCards().first().click({ position: { x: 20, y: 10 } });
    await expect(page.locator('[data-testid="tl-regenerate"]')).toBeEnabled();
    await page.locator('[data-testid="tl-regenerate"]').click();
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    const prefilled = await modal.locator('[data-k="text"]').inputValue();
    note('regenerate window text', prefilled.slice(0, 40));
    expect(prefilled).toBe(LINE_A);
    await generateInModal(page, modal, LINE_B);
    await addFromModal(page, modal);
    await page.waitForTimeout(1500);
    const after = await geom(speechCards());
    note('regenerate geometry', { before, after });
    expect(after.length, 'still one narration clip: it was replaced, not added').toBe(1);
    expect(Math.abs(after[0].start - before.start), 'same place').toBeLessThan(0.05);
    expect(after[0].id, 'same clip').toBe(before.id);
    results['TLN-032'] = { clipId: after[0].id, startBefore: before.start, startAfter: after[0].start, lengthBefore: before.end - before.start, lengthAfter: after[0].end - after[0].start, windowPrefilledWithOldText: true };
  });

  // ── TLN-018 waveform ──
  const speechCard = speechCards().first();
  const lit = await speechCard.locator('canvas').first().evaluate((cv) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n += 1; return n; });
  expect(lit).toBeGreaterThan(200);
  results['TLN-018'] = { litPixels: lit };

  // ── TLN-022 / TLN-023 word and phrase markers ──
  await test.step('word and phrase markers', async () => {
    const ticks = speechCard.locator('.clip-card__speech-mark');
    expect(await ticks.count()).toBeGreaterThan(5);
    await expect(ticks.first()).toBeHidden(); // off until switched on
    await page.locator('[data-testid="tl-word-markers"]').click();
    await expect(ticks.first()).toBeVisible();
    const words = await ticks.evaluateAll((els) => els.map((e) => ({ w: e.getAttribute('data-word'), at: Number(e.getAttribute('data-at')), phrase: e.getAttribute('data-phrase') === 'true', x: e.getBoundingClientRect().x })));
    note('word markers', words);
    expect(words.map((w) => w.at)).toEqual([...words.map((w) => w.at)].sort((a, b) => a - b));
    expect(words[0].w.toLowerCase()).toBe('welcome');
    const lx = await laneX(), k = await pps();
    for (const w of words) expect(Math.abs((w.x + 3 - lx) / k - w.at), `marker for "${w.w}" is drawn at its time`).toBeLessThan(0.12);
    await page.locator('[data-testid="tl-word-markers"]').click();
    await page.locator('[data-testid="tl-phrase-markers"]').click();
    const visible = await ticks.evaluateAll((els) => els.filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.getAttribute('data-word')));
    const phrases = words.filter((w) => w.phrase).map((w) => w.w);
    note('phrase markers visible', { visible, phrases });
    expect(visible.length).toBeGreaterThanOrEqual(2);
    expect(visible.length).toBeLessThan(words.length);
    expect(visible).toEqual(phrases);
    await page.locator('[data-testid="tl-word-markers"]').click(); // both on again: clicking a marker moves the playhead
    await shot('word-phrase-markers.png');
    const target = words[3];
    await ticks.nth(3).click({ force: true });
    await page.waitForTimeout(500);
    const ph = await playhead();
    note('playhead after clicking a word marker', { word: target.w, at: target.at, playhead: ph });
    expect(Math.abs(ph - target.at)).toBeLessThan(0.1);
    results['TLN-022'] = { words: words.map((w) => [w.w, w.at]), clickedWord: target.w, playheadAfterClick: ph };
    results['TLN-023'] = { phraseStarts: phrases, visibleWithPhraseOnly: visible };
    await page.locator('[data-testid="tl-word-markers"]').click();
    await page.locator('[data-testid="tl-phrase-markers"]').click();
  });

  // ── TLN-020 scrubbing: click and drag along the ruler ──
  await test.step('scrubbing', async () => {
    const rb = await page.locator('.timeline-editor__ruler').first().boundingBox();
    const y = rb.y + rb.height / 2;
    await page.mouse.click(await secToX(2.0), y);
    await page.waitForTimeout(300);
    const a = await playhead();
    await page.mouse.move(await secToX(2.0), y); await page.mouse.down();
    const seen = [];
    for (const s of [3, 4, 5, 6]) { await page.mouse.move(await secToX(s), y, { steps: 4 }); await page.waitForTimeout(150); seen.push(await playhead()); }
    await page.mouse.up();
    note('scrub', { clickAt2: a, whileDragging: seen });
    expect(Math.abs(a - 2.0)).toBeLessThan(0.3);
    expect(Math.abs(seen[3] - 6.0)).toBeLessThan(0.3);
    expect(seen[0]).toBeLessThan(seen[3]);
    results['TLN-020'] = { clickAt2s: a, drag: seen };
  });

  // ── TLN-027 snapping + TLN-024 dragging + TLN-028/029 undo and redo ──
  await test.step('snapping, dragging, undo, redo', async () => {
    const g0 = (await geom(speechCards()))[0];
    await expect(page.locator('button[title^="Snap ON"]')).toBeVisible();
    await dragBy(speechCards().first(), 1.93);
    const g1 = (await geom(speechCards()))[0];
    note('drag with snap on', { from: g0.start, to: g1.start });
    // Snap ON: the start or the end lands on a snap target (another clip edge, the playhead) or else on the half-second grid
    const others = (await geom(page.locator('.clip-card'))).filter((g) => g.id !== g0.id);
    const ph = await playhead();
    const targets = [ph, ...others.flatMap((g) => [g.start, g.end])];
    const dur = g1.end - g1.start;
    const edgeHit = targets.find((t) => Math.abs(g1.start - t) < 0.06 || Math.abs(g1.start + dur - t) < 0.06);
    const onGrid = Math.abs(g1.start * 2 - Math.round(g1.start * 2)) < 0.06;
    note('snap target', { start: g1.start, end: g1.start + dur, playhead: ph, edgeHit: edgeHit ?? null, onGrid });
    expect(edgeHit !== undefined || onGrid, 'with Snap on the clip lands on a snap target (clip edge, playhead or half-second grid)').toBe(true);
    results['TLN-024'] = { movedFrom: g0.start, movedTo: g1.start, requested: 1.93 };
    results['TLN-027'] = { snapOnLandedAt: g1.start, edgeHit: edgeHit ?? null, onGrid };
    await expect(page.locator('[data-testid="tl-undo"]')).toBeEnabled();
    await page.locator('[data-testid="tl-undo"]').click();
    await page.waitForTimeout(600);
    const gU = (await geom(speechCards()))[0];
    await page.locator('[data-testid="tl-redo"]').click();
    await page.waitForTimeout(600);
    const gR = (await geom(speechCards()))[0];
    note('undo / redo', { afterUndo: gU.start, afterRedo: gR.start });
    expect(Math.abs(gU.start - g0.start), 'Undo puts the clip back').toBeLessThan(0.08);
    expect(Math.abs(gR.start - g1.start), 'Redo moves it again').toBeLessThan(0.08);
    results['TLN-028'] = { before: g0.start, afterUndo: gU.start };
    results['TLN-029'] = { afterRedo: gR.start };
    // snap off: the same kind of drag lands between the half seconds (frame grid)
    await page.locator('button[title^="Snap ON"]').click();
    await expect(page.locator('button[title^="Snap OFF"]')).toBeVisible();
    await dragBy(speechCards().first(), 0.37);
    const g2 = (await geom(speechCards()))[0];
    const offGrid = Math.abs(g2.start * 2 - Math.round(g2.start * 2));
    note('drag with snap off', { to: g2.start, offGrid });
    expect(offGrid, 'with Snap off the clip is not forced onto the half-second grid').toBeGreaterThan(0.1);
    results['TLN-027'].snapOffLandedAt = g2.start;
    await page.locator('button[title^="Snap OFF"]').click();
    await dragBy(speechCards().first(), 2.0 - g2.start); // back to exactly 2.0 for the render
    const g3 = (await geom(speechCards()))[0];
    expect(Math.abs(g3.start - 2.0)).toBeLessThan(0.1);
  });

  // ── TLN-019 zoom ──
  await test.step('zoom', async () => {
    const k0 = await pps();
    const slider = page.locator('.timeline-bottom-bar__zoom-slider').nth(1);
    const v0 = Number(await slider.inputValue());
    await slider.evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, v0 + 120);
    await page.waitForTimeout(500);
    const k1 = await pps();
    await shot('zoomed-in.png');
    await page.locator('button[title="Fit timeline to view"]').click();
    await page.waitForTimeout(600);
    const k2 = await pps();
    note('zoom px per second', { start: k0, zoomedIn: k1, fit: k2, sliderStart: v0 });
    expect(k1, 'moving the slider zooms in').toBeGreaterThan(k0 * 1.3);
    expect(k2, 'Fit timeline brings the whole sequence into view').not.toBeCloseTo(k1, 0);
    results['TLN-019'] = { pxPerSecondBefore: k0, afterSlider: k1, afterFit: k2 };
    await slider.evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, v0);
    await page.waitForTimeout(500);
  });

  // ── TLN-031 track locking ──
  await test.step('track locking', async () => {
    const speechRow = rowOf('Smart Speech');
    const before = (await geom(speechCards()))[0];
    await speechRow.locator('.track-row__lock-btn').click();
    await expect(speechRow.locator('.track-row__lock-btn--active')).toBeVisible();
    await dragBy(speechCards().first(), 1.0);
    const during = (await geom(speechCards()))[0];
    note('drag on a locked track', { before: before.start, during: during.start });
    expect(Math.abs(during.start - before.start), 'a locked track does not move').toBeLessThan(0.03);
    await speechRow.locator('.track-row__lock-btn').click();
    await dragBy(speechCards().first(), 1.0);
    const after = (await geom(speechCards()))[0];
    expect(after.start - before.start, 'after unlocking the clip moves again').toBeGreaterThan(0.4);
    results['TLN-031'] = { lockedMovedBy: during.start - before.start, unlockedMovedBy: after.start - before.start };
    await dragBy(speechCards().first(), 2.0 - after.start);
    await page.locator('[data-testid="tl-undo"]').isEnabled();
  });

  // ── TLN-026 splitting (blade) and TLN-025 trimming, TLN-030 scene locking on the picture ──
  await test.step('split the picture into two scenes, scene lock, preview scene', async () => {
    await page.locator('button[title^="Blade Tool"]').click();
    const lx = await laneX(); const k = await pps();
    const vb = await v1Cards().first().boundingBox();
    await page.mouse.click(lx + 4.0 * k, vb.y + vb.height / 2);
    await page.waitForTimeout(800);
    await page.locator('button[title^="Selection Tool"]').click();
    const cards = await geom(v1Cards());
    note('V1 after split at 4 s', cards);
    expect(cards.length, 'the picture is now two scenes').toBe(2);
    expect(Math.abs(cards[0].end - 4.0)).toBeLessThan(0.3);
    results['TLN-026'] = { pictureSplitAt: cards[0].end, scenes: cards.map((c) => [c.start, c.end]) };
    // lock scene 1
    await v1Cards().first().click({ position: { x: 30, y: 10 } });
    await page.locator('[data-testid="tl-scene-lock"]').click();
    await expect(v1Cards().first()).toHaveAttribute('data-scene-locked', 'true');
    const before = (await geom(v1Cards()))[0];
    await dragBy(v1Cards().first(), 1.0);
    const after = (await geom(v1Cards()))[0];
    const hb = await v1Cards().first().locator('.clip-card__trim-handle--right').boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down(); await page.mouse.move(hb.x - 60, hb.y + hb.height / 2, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(500);
    const trimmed = (await geom(v1Cards()))[0];
    await page.locator('button[title^="Blade Tool"]').click();
    await page.mouse.click(lx + 2.0 * k, vb.y + vb.height / 2); await page.waitForTimeout(600);
    await page.locator('button[title^="Selection Tool"]').click();
    const stillTwo = (await geom(v1Cards())).length;
    note('locked scene', { moved: after.start - before.start, trimmedEnd: trimmed.end - before.end, scenesAfterBlade: stillTwo });
    expect(Math.abs(after.start - before.start), 'a locked scene does not move').toBeLessThan(0.03);
    expect(Math.abs(trimmed.end - before.end), 'a locked scene is not trimmed').toBeLessThan(0.03);
    expect(stillTwo, 'a locked scene is not split').toBe(2);
    // the voice window opens with the scene's length locked
    await speechCards().first().click({ position: { x: 20, y: 10 } });
    await v1Cards().first().click({ position: { x: 30, y: 10 } });
    await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click();
    const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    const lockedBox = await modal.locator('[data-fit="sceneLock"]').isChecked().catch(() => null);
    note('voice window "Lock this scene\'s length"', lockedBox);
    expect(lockedBox).toBe(true);
    await shot('scene-locked-voice-window.png');
    await modal.locator('.speech-modal__close, [data-act="close"], button[aria-label="Close"]').first().click().catch(async () => { await page.keyboard.press('Escape'); });
    await modal.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    results['TLN-030'] = { lockedSceneMovedBy: after.start - before.start, trimmedBy: trimmed.end - before.end, splitAttempt: `${stillTwo} scenes`, voiceWindowSceneLengthLocked: lockedBox };
    await v1Cards().first().click({ position: { x: 30, y: 10 } });
    await page.locator('[data-testid="tl-scene-lock"]').click();
    await expect(v1Cards().first()).not.toHaveAttribute('data-scene-locked', 'true');
    // TLN-033 preview scene: scene 2 only (4 to 8 s)
    const sc2 = (await geom(v1Cards()))[1];
    await v1Cards().nth(1).click({ position: { x: 30, y: 10 } });
    await page.locator('[data-testid="tl-preview-scene"]').click();
    await expect(page.locator('[data-testid="tl-status"]')).toHaveAttribute('data-preview', 'scene', { timeout: 10000 });
    const seen = [];
    for (const t0 = Date.now(); Date.now() - t0 < 30000;) { seen.push(await playhead()); if (await page.locator('[data-testid="tl-status"]').getAttribute('data-preview') === 'idle') break; await page.waitForTimeout(400); }
    const endAt = await playhead();
    note('scene preview', { first: seen[0], last: endAt, samples: seen.length });
    expect(Math.min(...seen), 'the preview starts at the scene start').toBeGreaterThan(sc2.start - 0.3);
    expect(Math.abs(endAt - sc2.end), 'it stops at the end of the selected scene').toBeLessThan(0.4);
    results['TLN-033'] = { sceneStart: sc2.start, sceneEnd: sc2.end, firstPlayhead: seen[0], stoppedAt: endAt };
  });

  // ── TLN-034 preview composition ──
  await test.step('preview composition', async () => {
    await page.locator('[data-testid="tl-preview-composition"]').click();
    await expect(page.locator('[data-testid="tl-status"]')).toHaveAttribute('data-preview', 'composition', { timeout: 10000 });
    const seen = new Set();
    for (const t0 = Date.now(); Date.now() - t0 < 40000;) { seen.add(Math.round((await playhead()) * 2) / 2); if (await page.locator('[data-testid="tl-status"]').getAttribute('data-preview') === 'idle') break; await page.waitForTimeout(400); }
    const endAt = await playhead();
    note('composition preview', { halfSecondsSeen: [...seen], endAt });
    expect(seen.size).toBeGreaterThan(6);
    results['TLN-034'] = { secondsSeen: [...seen], stoppedAt: endAt };
  });

  // ── split + trim the narration, mute the original, render ──
  await test.step('split and trim the narration', async () => {
    const g = (await geom(speechCards()))[0];
    const lx = await laneX(); const k = await pps();
    await page.locator('button[title^="Blade Tool"]').click();
    const cb = await speechCards().first().boundingBox();
    await page.mouse.click(lx + ((g.start + g.end) / 2) * k, cb.y + cb.height / 2);
    await page.waitForTimeout(800);
    await page.locator('button[title^="Selection Tool"]').click();
    let pieces = await geom(speechCards());
    note('narration pieces after the split', pieces);
    expect(pieces.length, 'the narration was split in two').toBe(2);
    pieces.sort((a, b) => a.start - b.start);
    results['TLN-026'].narrationSplitInto = pieces.map((p) => [p.start, p.end]);
    // push the second piece 1.5 s later (a gap in the middle of the line)
    await dragBy(speechCards().nth(1), 1.5, { grab: 0.5 });
    pieces = (await geom(speechCards())).sort((a, b) => a.start - b.start);
    // trim the end of the second piece by about 0.6 s
    const second = page.locator(`.clip-card[data-clip-id="${pieces[1].id}"]`);
    const hb = await second.locator('.clip-card__trim-handle--right').boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down(); await page.mouse.move(hb.x - 0.6 * k, hb.y + hb.height / 2, { steps: 10 }); await page.mouse.up();
    await page.waitForTimeout(700);
    pieces = (await geom(speechCards())).sort((a, b) => a.start - b.start);
    note('narration pieces after move and trim', pieces);
    expect(pieces[1].start - pieces[0].end, 'a gap between the two pieces').toBeGreaterThan(1.0);
    results['TLN-025'] = { secondPieceEndBefore: g.end + 1.5, secondPieceEndAfter: pieces[1].end };
    results.pieces = pieces;
    await shot('before-render.png');
  });
  await test.step('mute the original audio track (TLN-011)', async () => {
    const a1 = rowOf('A1');
    await a1.locator('button[title="Mute"]').click();
    await expect(a1.locator('button[title="Unmute"]')).toBeVisible();
  });

  const mp4 = path.join(OUT, 'advanced-edit-muted-original.mp4');
  await renderMp4(page, mp4, { preset: 'draft', fps: 24 });
  const span = soundSpan(mp4);
  const pcs = results.pieces;
  const toneMuted = toneDb(mp4, 0.2, 1.6);
  note('render 1', { span: span.sound, toneMuted, pieces: pcs.map((p) => [p.start, p.end]) });
  // sound segments: the first starts near piece 1, there is a silence about the size of the gap, the last one ends near piece 2's end
  expect(span.firstSoundSec, 'speech starts with the first piece (it was moved to 2 s)').toBeGreaterThan(pcs[0].start - 0.1);
  expect(Math.abs(span.firstSoundSec - pcs[0].start), 'first piece placed where the timeline says').toBeLessThan(0.5);
  const gaps = span.silences.filter(([a, b]) => a > pcs[0].start && b < pcs[1].end && b - a > 0.9);
  note('gaps inside the speech', gaps);
  expect(gaps.length, 'the 1.5 s gap made by dragging the second piece is audible as silence').toBeGreaterThanOrEqual(1);
  expect(Math.abs(span.lastSoundSec - pcs[1].end), 'the trimmed end is where the sound stops').toBeLessThan(0.5);
  expect(toneMuted, 'the muted original audio (330 Hz tone) is not in the file').toBeLessThan(-55);
  results.render1 = { soundSegments: span.sound, silences: span.silences, gapsInsideSpeech: gaps, toneLevelWhileMuted: toneMuted, referenceToneLevel: refTone, expectedPieces: pcs.map((p) => [p.start, p.end]) };

  // render 2: unmute the original: the tone comes back (proves the first result was the mute, not a silent pipeline)
  await backToEdit(page);
  await rowOf('A1').locator('button[title="Unmute"]').click();
  const mp4b = path.join(OUT, 'advanced-edit-original-audible.mp4');
  await renderMp4(page, mp4b, { preset: 'draft', fps: 24 });
  const toneOn = toneDb(mp4b, 0.2, 1.6);
  note('render 2', { toneOn });
  expect(toneOn, 'with the original unmuted the tone is in the file').toBeGreaterThan(-40);
  results.render2 = { toneLevelWhenUnmuted: toneOn };
  results['TLN-011'].mutedToneDb = toneMuted; results['TLN-011'].unmutedToneDb = toneOn;
  expect(paid).toEqual([]);

  fs.writeFileSync(path.join(OUT, 'advanced-proof.json'), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 1));
  if (EVID) { fs.mkdirSync(EVID, { recursive: true }); for (const f of ['advanced-proof.json', 'run-log.json', 'word-phrase-markers.png', 'zoomed-in.png', 'scene-locked-voice-window.png', 'before-render.png', 'advanced-edit-muted-original.mp4', 'advanced-edit-original-audible.mp4']) { try { fs.copyFileSync(path.join(OUT, f), path.join(EVID, f)); } catch { /* optional */ } } }
});
