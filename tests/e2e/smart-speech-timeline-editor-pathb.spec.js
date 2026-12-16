// tests/e2e/smart-speech-timeline-editor-pathb.spec.js
//
// TLN-012 music track, TLN-013 sound effects track, TLN-014 captions track, TLN-015 personalized text track, TLN-016 personalized image track,
// and Path B (REN-012..017): the full render of a timeline that holds narration, music, a sound effect, captions, a Smart Text with {{firstName}}
// and a Personalized Image, rendered for one contact. Every control is a real click; the effect is read back from the downloaded MP4
// (ffprobe, band-pass levels per time window, Whisper, frames read with OCR and a pixel colour) and from the Export tab's stage list.
//   node scripts/speech-live/run-locked.mjs c2-tln npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-timeline-editor-pathb.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { watchNetwork, warmDevServer, watchPage, run, verifyMp4 } from './smart-speech-helpers.js';
import { APP, newContext, openEditor, uploadViaCard, dragAssetToTrack, makeToneVideo, makeMusic, addSpeechViaLane, backToEdit } from './tln-helpers.js';

const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/timeline-editor-pathb');
const LANGDIR = process.env.SS_LANGDIR || '/tmp/c2/lang';
const LINE = 'Welcome to Acme Dental. Schedule your appointment today.';
test.setTimeout(75 * 60 * 1000);

const band = (file, t0, t1, hz) => {
  const out = (() => { try { return run('sh', ['-c', `ffmpeg -hide_banner -ss ${t0} -t ${t1 - t0} -i ${JSON.stringify(file)} -vn -af "bandpass=f=${hz}:width_type=h:w=40,volumedetect" -f null - 2>&1`]); } catch (e) { return String(e.stdout || ''); } })();
  const m = /mean_volume: (-?[\d.]+) dB/.exec(out); return m ? Number(m[1]) : -91;
};
const frameRgb = (file, t, xr, yr) => {
  const buf = Buffer.from(run('sh', ['-c', `ffmpeg -v error -ss ${t} -i ${JSON.stringify(file)} -frames:v 1 -vf "crop=iw*0.06:ih*0.10:iw*${xr}:ih*${yr},scale=1:1" -f rawvideo -pix_fmt rgb24 - | base64`]), 'base64');
  return [buf[0], buf[1], buf[2]];
};

test('Path B: music, sound effects, captions, personalized text and image, per-contact render with its stage list', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const steps = {};
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[pathb] ${k}`, v === undefined ? '' : JSON.stringify(v).slice(0, 700)); };
  const step = async (name, fn) => { try { await fn(); steps[name] = 'ok'; note(`STEP ok ${name}`); } catch (e) { steps[name] = `FAILED: ${String(e.message || e).split('\n')[0].slice(0, 300)}`; note(`STEP FAILED ${name}`, steps[name]); await page.screenshot({ path: path.join(OUT, `fail-${name.replace(/\W+/g, '-')}.png`) }).catch(() => {}); } };

  const source = makeToneVideo(OUT);
  const music = makeMusic(OUT, 6);
  const sfx = path.join(OUT, 'sfx-beep.wav');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=1500:sample_rate=48000:duration=1', '-af', 'volume=0.6', '-ac', '2', sfx]);
  const logo = path.join(OUT, 'logo-red.png');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0xFF0000:s=256x256:d=1', '-frames:v', '1', logo]);
  const logoUrl = `data:image/png;base64,${fs.readFileSync(logo).toString('base64')}`;

  const context = await newContext(browser, { width: 1600, height: 1500 }); // tall: the timeline needs room for the extra tracks
  await warmDevServer(context, APP);
  const { paid } = watchNetwork(context);
  var page = await context.newPage();
  watchPage(page, note);
  await openEditor(page, 'Path B test');
  await uploadViaCard(page, source);
  await dragAssetToTrack(page, 'source-video', 'V1');
  const v1 = await page.locator('.track-row').filter({ has: page.locator('.track-row__label-text', { hasText: /^V1$/ }) }).locator('.clip-card').first().boundingBox();
  const pps = v1.width / 8;
  const clipsLeft = (await page.locator('.track-row__clips').first().boundingBox()).x;
  note('pixels per second', pps);

  // import the music and the sound effect into the media pool with the real Import button
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.locator('button[title="Import media files"]').click();
  await (await chooser).setFiles([music, sfx]);
  await page.waitForTimeout(6000);

  const dragToTrack = async (assetText, label, atSec) => {
    const asset = page.getByText(assetText, { exact: false }).first();
    const lb = await page.locator('.track-row__label-text', { hasText: new RegExp(`^${label}$`) }).first().boundingBox();
    const ab = await asset.boundingBox();
    await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
    await page.mouse.move(clipsLeft + atSec * pps + 4, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
    await page.waitForTimeout(2500);
  };
  const shrinkTracks = async () => {
    const sl = page.locator('.timeline-bottom-bar__zoom-slider').nth(0);
    await sl.evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, el.min); el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForTimeout(600);
  };
  const addTrack = async (testid) => {
    await page.locator('.timeline-bottom-bar button[title="Add one track"], .timeline-bottom-bar button[aria-label="Add one track"]').first().click();
    await page.locator(`[data-testid="${testid}"]`).click();
    await page.waitForTimeout(1200);
    await shrinkTracks();
    await page.waitForTimeout(800);
  };

  await step('TLN-012 music track', async () => {
    await addTrack('add-music-track');
    await dragToTrack('music-bed', 'Music', 0);
    const clip = page.locator('.track-row', { has: page.locator('.track-row__label-text', { hasText: /^Music$/ }) }).locator('.clip-card');
    expect(await clip.count(), 'the music clip is on the Music track').toBe(1);
    const b = await clip.boundingBox();
    note('music clip', { left: (b.x - clipsLeft) / pps, width: b.width / pps });
    expect(Math.abs(b.width / pps - 6)).toBeLessThan(0.3);
  });
  await step('TLN-013 sound effects track', async () => {
    await addTrack('add-sfx-track');
    await dragToTrack('sfx-beep', 'Sound effects', 5.5);
    const clip = page.locator('.track-row', { has: page.locator('.track-row__label-text', { hasText: /^Sound effects$/ }) }).locator('.clip-card');
    expect(await clip.count(), 'the sound effect is on the Sound effects track').toBe(1);
    const b = await clip.boundingBox();
    note('sfx clip', { left: (b.x - clipsLeft) / pps, width: b.width / pps });
    expect(Math.abs((b.x - clipsLeft) / pps - 5.5)).toBeLessThan(0.4);
  });

  await addSpeechViaLane(page, LINE);
  await page.screenshot({ path: path.join(OUT, 'after-speech.png') });

  await step('TLN-014 captions track', async () => {
    await page.locator('.track-row', { has: page.locator('.track-row__label-text', { hasText: /^Smart Speech$/ }) }).locator('.clip-card').first().click();
    await page.locator('[data-testid="tl-captions"]').click();
    await expect(page.locator('[data-testid="tl-status"] [data-status="captions"]')).toContainText('Captions made', { timeout: 15000 });
    const cues = await page.locator('[data-testid="caption-cue"]').count();
    note('caption cues on the lane', cues);
    expect(cues, 'the caption lane shows cues').toBeGreaterThan(0);
  });

  const addOverlay = async (label, search) => {
    await page.locator('[data-testid="overlay-lane"] button[aria-label="Add to timeline"]').click();
    const dlg = page.locator('[role="dialog"]').last();
    await dlg.getByRole('tab', { name: /Overlays & forms/ }).click().catch(async () => { await dlg.getByText(/Overlays & forms/).first().click(); });
    await page.waitForTimeout(800);
    const modal = page.locator('.cg-modal__backdrop[aria-label="Add to timeline window"]');
    const card = modal.getByText(label, { exact: true }).first();
    await card.scrollIntoViewIfNeeded({ timeout: 10000 }).catch(() => {});
    const bb = await card.boundingBox({ timeout: 10000 });
    note('overlay card box', { label, bb });
    await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.waitForTimeout(2000);
    if (await dlg.isVisible().catch(() => false)) await page.keyboard.press('Escape');
    await page.waitForTimeout(1000);
  };
  await step('TLN-016 personalized image track', async () => {
    await addOverlay('Personalized Image');
    const n = await page.locator('[data-testid^="overlay-card-"]').count();
    note('overlay cards', n);
    expect(n).toBeGreaterThan(0);
  });
  await step('TLN-015 personalized text track', async () => {
    await addOverlay('Smart Text');
    const n = await page.locator('[data-testid^="overlay-card-"]').count();
    note('overlay cards', n);
    expect(n).toBeGreaterThan(1);
    // the text is edited where the panel offers it
    const cards = page.locator('[data-testid^="overlay-card-"]');
    await cards.nth(n - 1).click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, 'smart-text-selected.png') });
    const box = page.locator('[role="textbox"][data-kind="rich-tokens"]').first();
    await box.waitFor({ timeout: 15000 });
    await box.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Hi ');
    // the first name goes in through the panel's own "Personalize: insert token" control
    const sel = page.locator('select:has(option)').filter({ has: page.locator('option', { hasText: /first name/i }) }).first();
    const optTexts = await sel.locator('option').allInnerTexts();
    note('token options', optTexts.slice(0, 12));
    await sel.selectOption({ label: optTexts.find((t) => /first name/i.test(t)) });
    await page.waitForTimeout(400);
    await box.click();
    await page.keyboard.press('End');
    await page.keyboard.type(', welcome');
    await box.blur();
    await page.waitForTimeout(800);
    const typed = (await box.innerText()) + ' | ' + (await box.innerHTML());
    note('smart text field value', typed);
    const done = /first/i.test(typed);
    note('text field found', done);
    expect(done, 'the Smart Text field is editable in the panel').toBe(true);
  });

  // one contact whose details fill the text and the image
  await page.evaluate(async (logoUrl) => {
    const store = await import('/src/lib/contactStore.js');
    store.saveContact({ id: 'c-sarah', name: 'Sarah Lee', firstName: 'Sarah', lastName: 'Lee', email: 'sarah@example.com', company: 'Acme Dental' });
    store.saveProfile({ id: 'c-sarah', contact: { name: 'Sarah Lee', firstName: 'Sarah', lastName: 'Lee', company: 'Acme Dental' }, personalization: { business: { businessName: 'Acme Dental' }, assets: { identities: [{ id: 'i1', url: logoUrl }], primaryIdentityId: 'i1', logos: [{ id: 'l1', url: logoUrl }], primaryLogoId: 'l1' } } });
  }, logoUrl);

  // the Export tab: one video for this contact, with the stage list
  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  await page.locator('.export-settings__render-btn').waitFor({ timeout: 30000 });
  await page.waitForTimeout(2500);
  const fastBox = page.locator('[data-testid="export-fast-audio"]');
  if (await fastBox.isVisible().catch(() => false)) await fastBox.uncheck();
  await page.locator('[data-testid="export-preset-draft"]').click().catch(() => {});
  await page.locator('[data-testid="export-fps"]').selectOption('24').catch(() => {});
  await page.screenshot({ path: path.join(OUT, 'export-tab.png') });
  note('personalized hub', (await page.locator('[data-testid="personalized-output"]').innerText().catch(() => '')).slice(0, 300));
  const mp4 = path.join(OUT, 'pathb.mp4');
  const dl = page.waitForEvent('download', { timeout: 20 * 60 * 1000 });
  await page.locator('[data-rp="export"]').click();
  const planSeen = [];
  const watcher = (async () => { for (let i = 0; i < 600; i++) { const t = await page.locator('[data-testid="render-plan"]').innerText().catch(() => ''); if (t && !planSeen.includes(t)) planSeen.push(t); await page.waitForTimeout(1000); } })();
  const download = await dl;
  await download.saveAs(mp4);
  note('download name', download.suggestedFilename());
  await page.locator('[data-testid="render-progress"][data-status="complete"]').waitFor({ timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3500);
  const plan = await page.locator('[data-testid="render-plan"] li').evaluateAll((els) => els.map((e) => ({ stage: e.getAttribute('data-stage'), status: e.getAttribute('data-status'), text: e.textContent })));
  note('render plan', plan);
  fs.writeFileSync(path.join(OUT, 'render-plan.json'), JSON.stringify({ final: plan, seenWhileRendering: planSeen }, null, 2));
  await page.screenshot({ path: path.join(OUT, 'export-done.png') });

  // ── the file ──
  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', mp4]));
  const vs = probe.streams.find((s) => s.codec_type === 'video'), as = probe.streams.find((s) => s.codec_type === 'audio');
  note('probe', { v: `${vs.codec_name} ${vs.width}x${vs.height} ${vs.r_frame_rate}`, a: as?.codec_name, dur: probe.format.duration });
  const levels = {
    music_880_in_1_4: band(mp4, 1, 4, 880), music_880_in_7_8: band(mp4, 7, 8, 880),
    sfx_1500_in_5_6_6_4: band(mp4, 5.6, 6.4, 1500), sfx_1500_in_4_2_5_2: band(mp4, 4.2, 5.2, 1500),
    original_330_in_1_4: band(mp4, 1, 4, 330),
  };
  note('band levels (dB)', levels);
  const ver = (() => { try { return verifyMp4(mp4, OUT, LINE, 'pathb', note, ['acme', 'dental']); } catch (e) { note('verifyMp4 failed', String(e.message).slice(0, 200)); return null; } })();
  const frames = [];
  for (const t of [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5]) { const f = path.join(OUT, `frame-${String(t).replace('.', '_')}.png`); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', f]); frames.push(f); }
  const ocr = JSON.parse(run('node', ['scripts/speech-live/ocr-frames.mjs', LANGDIR, ...frames]));
  const ocrText = Object.values(ocr).join(' | ');
  note('frame text (OCR)', ocrText.slice(0, 500));
  const rgb = frameRgb(mp4, 2, 0.28, 0.16);
  note('pixel in the personalized image area (RGB)', rgb);
  fs.writeFileSync(path.join(OUT, 'pathb-proof.json'), JSON.stringify({ steps, probe: { video: vs, audio: as, format: probe.format }, levels, ocr, rgb, plan, planSeen, whisper: ver?.whisper, hosts: 'see log', paid }, null, 2));

  // assertions: the effect shows in the file
  expect(steps['TLN-012 music track']).toBe('ok'); expect(steps['TLN-013 sound effects track']).toBe('ok'); expect(steps['TLN-014 captions track']).toBe('ok');
  expect(steps['TLN-015 personalized text track']).toBe('ok'); expect(steps['TLN-016 personalized image track']).toBe('ok');
  expect(levels.music_880_in_1_4, 'the music is in the mix under the narration').toBeGreaterThan(-50);
  expect(levels.music_880_in_7_8, 'the music stops where its clip ends').toBeLessThan(levels.music_880_in_1_4 - 20);
  expect(levels.sfx_1500_in_5_6_6_4, 'the sound effect is heard where it was placed').toBeGreaterThan(-50);
  expect(levels.sfx_1500_in_4_2_5_2, 'and not just before it (4.2 to 5.2 s, after the narration, before the sound effect)').toBeLessThan(levels.sfx_1500_in_5_6_6_4 - 20);
  expect(levels.original_330_in_1_4, 'the original audio is still in the mix').toBeGreaterThan(-45);
  expect(/sarah/i.test(ocrText), 'the contact first name is drawn in the picture (token resolved)').toBe(true);
  expect(/\{\{|firstName/.test(ocrText), 'no raw token is drawn').toBe(false);
  expect(rgb[0] > 200 && rgb[1] < 70 && rgb[2] < 70, `the contact image is drawn (RGB ${rgb})`).toBe(true);
  expect(/appointment|schedule/i.test(ocrText), 'captions of the narration are burned in').toBe(true);
  expect(paid, `paid hosts contacted: ${paid.join(', ')}`).toEqual([]);
  const by = Object.fromEntries(plan.map((p) => [p.stage, p]));
  for (const id of ['tokens', 'timing', 'layers', 'captions', 'mix', 'encode', 'mux']) expect(by[id], `stage ${id} listed`).toBeTruthy();
  expect(by.tokens.text).toMatch(/1 of 2 filled from the contact; 0 unresolved text removed/);
  expect(by.timing.text).toMatch(/1 narration clip/);
  expect(by.captions.status).toBe('done');
  expect(by.mix.text).toMatch(/1 speech \+ 3 other audio/);
  expect(by.encode.status).toBe('done'); expect(by.mux.status).toBe('done');
});
