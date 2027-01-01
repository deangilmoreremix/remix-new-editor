// tests/e2e/smart-speech-extra-X-captions-studio.spec.js
//
// Captions through the REAL app in real Chromium (nothing mocked): Personalization Modal -> step 3 Captions -> Open Caption Studio ->
// upload a video with real speech -> Whisper in the browser writes the captions (CAP-001, compared with an independent Whisper run in
// Node on the same audio) -> template, animation, font, size, colours, outline, shadow, background, position and safe zone are set with
// the window's own controls -> "Render video" burns them into a real MP4 -> frames of that MP4 are measured pixel by pixel.
//   APP=http://127.0.0.1:3422 SS_OUT=docs/evidence/smart-speech/captions SS_REF=<ref-src.json from whisper-words.mjs on the source>
//   node scripts/speech-live/run-locked.mjs captions npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-X-captions-studio
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, lev } from './smart-speech-helpers.js';
import { cacheHfModel } from './head-model-cache.js';
import { grabFrame, probeSize, drawnBox, countColor, touching, textRows } from './captions-frames.js';

const APP = process.env.APP || 'http://127.0.0.1:3422';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/captions');
const TMP = process.env.SS_TMP || path.join('/tmp', 'captions-run');
const SRC_H = path.join(process.cwd(), 'docs/evidence/smart-speech/captions/source-speech-1280x720.mp4');
const SRC_V = path.join(process.cwd(), 'docs/evidence/smart-speech/captions/source-speech-720x1280.mp4');
const REF = process.env.SS_REF ? JSON.parse(fs.readFileSync(process.env.SS_REF, 'utf8')) : null;
test.setTimeout(75 * 60 * 1000);

const BG = [48, 48, 48];
const SPOKEN = 'Hi Sarah, this video is for Maple Dental. Free check up.'; // the line the source audio was synthesised from (docs/evidence/smart-speech/wave3-qa-batch-tests/batch/W1)
const SRT = `1
00:00:00,200 --> 00:00:01,000
欢迎来到我们的牙科诊所，今天预约即可免费获得一次全面口腔检查，名额有限

2
00:00:01,200 --> 00:00:02,000
ようこそ私たちの歯科医院へ。今日ご予約いただくと無料で検診を受けられます。

3
00:00:02,200 --> 00:00:03,000
ยินดีต้อนรับสู่คลินิกทันตกรรมของเรานัดหมายวันนี้รับการตรวจฟันฟรีทันที

4
00:00:03,200 --> 00:00:04,000
مرحبا بكم في عيادتنا لطب الأسنان احجز موعدك اليوم واحصل على فحص مجاني كامل

5
00:00:04,200 --> 00:00:05,000
हमारे दंत चिकित्सालय में आपका स्वागत है आज ही अपॉइंटमेंट बुक करें और निःशुल्क जांच पाएं
`;

test('Caption Studio in the real app: captions from the video speech, every style control, burned into a real MP4', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
  fs.writeFileSync(path.join(TMP, 'wrap.srt'), SRT);
  const R = { startedAt: new Date().toISOString(), cap001: {}, renders: {} };
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[captions]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  const net = watchNetwork(context);
  await cacheHfModel(context, note, /huggingface\.co\/onnx-community\/whisper-/);
  await warmDevServer(context, APP);
  const page = await context.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  // the studio's own sample is an image: upload the real-speech video on step 2 so the Captions panel has a video to work on
  await root.getByRole('button', { name: /^continue/i }).first().click();
  await root.getByRole('tab', { name: /^upload$/i }).first().click({ timeout: 60000 });
  await root.locator('#guided-video-upload').waitFor({ timeout: 60000 });
  await root.locator('#guided-video-upload').setInputFiles(SRC_H);
  await page.waitForTimeout(3000);
  await goToStep3(page, root);
  await root.locator('[data-testid="captions-open-studio"]').scrollIntoViewIfNeeded();
  await expect(root.locator('[data-testid="captions-open-studio"]')).toBeEnabled({ timeout: 60000 });
  await root.locator('[data-testid="captions-open-studio"]').click();
  const dlg = page.locator('.csm-dialog');
  await dlg.waitFor({ timeout: 60000 });
  note('studio open', true);

  const tab = async (id) => { await dlg.locator(`[data-act="tab"][data-tab="${id}"]`).click(); await page.waitForTimeout(300); };
  const upload = async (file) => {
    await tab('generate');
    await dlg.locator('[data-act="src"][data-s="upload"]').click();
    await dlg.locator('[data-file]').setInputFiles(file);
    await expect(dlg.locator('[data-act="generate"]')).toBeEnabled({ timeout: 60000 });
  };
  const setStyle = async (key, value) => {
    await tab('style');
    const el = dlg.locator(`[data-style="${key}"]`).first();
    const tag = await el.evaluate((e) => e.tagName + ':' + (e.type || ''));
    if (tag.startsWith('SELECT')) await el.selectOption(String(value));
    else if (tag.endsWith('checkbox')) await el.setChecked(!!value);
    else await el.evaluate((e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, value);
    await page.waitForTimeout(150);
  };
  const setShadow = async (mode, color) => {
    await tab('style');
    await dlg.locator('[data-shadow="mode"]').selectOption(mode);
    if (color) await dlg.locator('[data-shadow="color"]').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, color);
  };
  const preset = async (id) => { await tab('style'); await dlg.locator(`[data-act="preset"][data-preset="${id}"]`).click(); await page.waitForTimeout(300); };
  const render = async (name, { embed = false } = {}) => {
    await tab('export');
    await dlg.locator('[data-testid="csm-embed-track"]').selectOption(embed ? 'yes' : 'no');
    await dlg.locator('[data-act="render"]').click();
    const t0 = Date.now();
    await dlg.locator('h4:has-text("Result")').waitFor({ timeout: 25 * 60 * 1000 });
    const b64 = await dlg.locator('h4:has-text("Result") + video').evaluate(async (v) => { const buf = new Uint8Array(await (await fetch(v.src)).arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s); });
    const file = path.join(TMP, `${name}.mp4`);
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    const heading = await dlg.locator('h4:has-text("Result")').innerText();
    note('rendered', { name, bytes: fs.statSync(file).size, seconds: (Date.now() - t0) / 1000, heading });
    return { file, heading, seconds: (Date.now() - t0) / 1000 };
  };
  const jpg = (file, t, name) => { const p = path.join(OUT, `${name}.jpg`); execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '6', p]); return path.relative(process.cwd(), p); };

  // ---------------------------------------------------------------- CAP-001: captions from the video's own speech ----------------
  await upload(SRC_H);
  const t0 = Date.now();
  await dlg.locator('[data-act="generate"]').click();
  for (;;) {
    const words = await dlg.locator('.csm-word').count().catch(() => 0);
    const err = await dlg.locator('.csm-err, [role="alert"]').allInnerTexts().catch(() => []);
    if (words > 3) break;
    if (err.join('').trim() && Date.now() - t0 > 20000) throw new Error('Studio reported: ' + err.join(' | '));
    await tab('edit').catch(() => {});
    if (Date.now() - t0 > 30 * 60 * 1000) throw new Error('Whisper did not finish in 30 min');
    await page.waitForTimeout(3000);
  }
  await tab('edit');
  const studioWords = await dlg.locator('.csm-word').evaluateAll((els) => els.map((b) => ({ text: b.textContent.trim(), startMs: Number(b.dataset.ms) })));
  const studioText = studioWords.map((w) => w.text).join(' ');
  const refText = REF?.text ?? '';
  const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const sim = refText ? 1 - lev(norm(studioText), norm(refText)) / Math.max(norm(studioText).length, norm(refText).length) : null;
  const refWords = REF?.words ?? [];
  const diffs = [];
  for (const w of studioWords) { const r = refWords.find((x) => norm(x.word) === norm(w.text) && Math.abs(x.startSec * 1000 - w.startMs) < 1500); if (r) diffs.push(Math.abs(r.startSec * 1000 - w.startMs)); }
  diffs.sort((a, b) => a - b);
  const simSpoken = 1 - lev(norm(studioText), norm(SPOKEN)) / Math.max(norm(studioText).length, norm(SPOKEN).length);
  R.cap001 = { spokenLine: SPOKEN, similarityToSpokenLine: Number(simSpoken.toFixed(2)), source: 'source-speech-1280x720.mp4 (real speech audio)', studioText, studioWordCount: studioWords.length, studioFirstWords: studioWords.slice(0, 12), referenceModel: REF?.model, referenceText: refText, similarity: sim === null ? null : Number(sim.toFixed(2)), matchedWords: diffs.length, medianStartDiffMs: diffs.length ? diffs[Math.floor(diffs.length / 2)] : null, seconds: (Date.now() - t0) / 1000 };
  note('cap001', R.cap001);
  expect(studioWords.length, 'the Studio wrote caption words from the speech').toBeGreaterThan(4);
  expect(simSpoken, 'captions agree with the line that was actually spoken').toBeGreaterThan(0.85);
  if (sim !== null) expect(sim, 'captions agree with an independent Whisper transcript of the same audio').toBeGreaterThan(0.6);
  await page.screenshot({ path: path.join(OUT, 'studio-captions-from-speech.jpg'), type: 'jpeg', quality: 70 }).catch(() => {});

  const frameAt = (file, which) => { const { W, H } = probeSize(file); const caps = studioWords; const w = caps[which]; return { W, H, t: (w.startMs + 250) / 1000 }; };
  const sz = probeSize(SRC_H);

  // ---------------------------------------------------------------- R1 template + animation (karaoke wipe) --------------------------
  await preset('capite-karaoke');
  await setStyle('positionY', 80); await setStyle('fontSize', 7);
  const r1 = await render('r1-karaoke');
  const w2 = studioWords[2];
  const f1a = grabFrame(r1.file, w2.startMs / 1000 + 0.02, sz.W, sz.H), f1b = grabFrame(r1.file, (studioWords[3] ?? w2).startMs / 1000 - 0.02, sz.W, sz.H);
  await tab('style');
  const hi = await dlg.locator('[data-style="highlightColor"]').first().inputValue(); const base = await dlg.locator('[data-style="color"]').first().inputValue();
  const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const box1a = drawnBox(f1a, BG), box1b = drawnBox(f1b, BG);
  R.renders.r1 = { preset: 'capite-karaoke', heading: r1.heading, baseColor: base, highlightColor: hi, highlightPixelsEarly: countColor(f1a, rgbOf(hi), 50), highlightPixelsLate: countColor(f1b, rgbOf(hi), 50), box: box1a, jpg: [jpg(r1.file, w2.startMs / 1000 + 0.02, 'r1-karaoke-early'), jpg(r1.file, (studioWords[3] ?? w2).startMs / 1000 - 0.02, 'r1-karaoke-late')] };
  note('r1', R.renders.r1);
  expect(box1a, 'captions are drawn').toBeTruthy();
  expect(R.renders.r1.highlightPixelsLate, 'the karaoke wipe has coloured more of the line later in the same caption').toBeGreaterThan(R.renders.r1.highlightPixelsEarly);

  // ---------------------------------------------------------------- R2 a different template -------------------------------------------
  await preset('capite-hormozi');
  await setStyle('positionY', 80); await setStyle('fontSize', 7);
  const r2 = await render('r2-hormozi');
  await tab('style');
  const baseB = await dlg.locator('[data-style="color"]').first().inputValue(); const fontB = await dlg.locator('[data-style="fontFamily"]').first().inputValue();
  const f2 = grabFrame(r2.file, w2.startMs / 1000 + 0.1, sz.W, sz.H);
  const hiB = await dlg.locator('[data-style="highlightColor"]').first().inputValue();
  R.renders.r2 = { preset: 'capite-hormozi', font: fontB, baseColor: baseB, highlightColor: hiB, highlightPixels: countColor(f2, rgbOf(hiB), 50), box: drawnBox(f2, BG), basePixels: countColor(f2, rgbOf(baseB), 50), jpg: [jpg(r2.file, w2.startMs / 1000 + 0.1, 'r2-hormozi')] };
  note('r2', R.renders.r2);
  expect(hiB.toLowerCase(), 'a different template carries different colours').not.toBe(hi.toLowerCase());
  expect(countColor(f2, rgbOf(hiB), 50), 'the second template draws its own highlight colour in the video').toBeGreaterThan(100);

  // ---------------------------------------------------------------- R3 custom A: font, colour, outline, shadow, position, size --------
  await preset('tiktok');
  await setStyle('fontFamily', 'Anton'); await setStyle('fontSize', 6); await setStyle('positionY', 25);
  await setStyle('color', '#00ff00'); await setStyle('highlightColor', '#00ff00');
  await setStyle('stroke', true); await setStyle('strokeColor', '#ff0000'); await setStyle('background', false); await setStyle('uppercase', false);
  await setShadow('on', '#0000ff');
  const r3 = await render('r3-custom-a');
  const tA = (studioWords[1].startMs + 120) / 1000;
  const f3 = grabFrame(r3.file, tA, sz.W, sz.H); const b3 = drawnBox(f3, BG);
  R.renders.r3 = { font: 'Anton', size: 6, positionY: 0.25, textGreen: countColor(f3, [0, 255, 0], 60), outlineRedTouchingText: touching(f3, [255, 0, 0], [0, 255, 0], 7, 60), shadowBlue: countColor(f3, [0, 0, 255], 110), box: b3, expectedCenterY: 0.25, jpg: [jpg(r3.file, tA, 'r3-custom-a')] };
  note('r3', R.renders.r3);

  // ---------------------------------------------------------------- R4 custom B: other font, size, colour, background box, position ---
  await setStyle('fontFamily', 'Inter'); await setStyle('fontSize', 9); await setStyle('positionY', 75);
  await setStyle('color', '#ffff00'); await setStyle('highlightColor', '#ffff00'); await setStyle('stroke', false); await setStyle('background', true); await setStyle('backgroundColor', '#0000ff');
  await setShadow('off');
  const r4 = await render('r4-custom-b');
  const f4 = grabFrame(r4.file, tA, sz.W, sz.H); const b4 = drawnBox(f4, BG);
  const boxColor = [0.4 * 48 + 0.6 * 0, 0.4 * 48 + 0.6 * 0, 0.4 * 48 + 0.6 * 255];
  R.renders.r4 = { font: 'Inter', size: 9, positionY: 0.75, textYellow: countColor(f4, [255, 255, 0], 60), backgroundBluePixels: countColor(f4, boxColor, 40), box: b4, expectedCenterY: 0.75, jpg: [jpg(r4.file, tA, 'r4-custom-b')] };
  note('r4', R.renders.r4);
  const sizeRatio = (R.renders.r4.box.h / R.renders.r3.box.h);
  R.fontSizeRatio = { r3Height: R.renders.r3.box.h, r4Height: R.renders.r4.box.h, ratio: Number(sizeRatio.toFixed(2)), note: 'size 9% vs 6% of the frame height, different fonts (Inter vs Anton): the drawn caption is taller by about the size ratio' };
  expect(R.renders.r3.textGreen, 'text colour #00ff00 reaches the pixels').toBeGreaterThan(300);
  expect(R.renders.r3.outlineRedTouchingText, 'a #ff0000 outline sits against the green letters').toBeGreaterThan(100);
  expect(R.renders.r3.shadowBlue, 'a #0000ff shadow is drawn').toBeGreaterThan(50);
  expect(Math.abs(R.renders.r3.box.cy - 0.25), 'positionY 25% puts the caption there').toBeLessThan(0.05);
  expect(R.renders.r4.textYellow, 'text colour #ffff00').toBeGreaterThan(300);
  expect(R.renders.r4.backgroundBluePixels, 'a #0000ff background box (60% opaque) is drawn behind the text').toBeGreaterThan(2000);
  expect(Math.abs(R.renders.r4.box.cy - 0.75), 'positionY 75%').toBeLessThan(0.06);
  expect(sizeRatio, 'a larger font size draws taller captions').toBeGreaterThan(1.25);

  // ---------------------------------------------------------------- R7 font and size alone (same text, same place, no box, no outline) -------
  await setStyle('stroke', false); await setStyle('background', false); await setStyle('positionY', 50); await setStyle('color', '#ffffff'); await setStyle('highlightColor', '#ffffff'); await setStyle('uppercase', false); await setShadow('off');
  const widthOf = async (name, font, size) => {
    await setStyle('fontFamily', font); await setStyle('fontSize', size);
    const r = await render(name);
    const b = drawnBox(grabFrame(r.file, tA, sz.W, sz.H), BG);
    return { font, size, widthPx: b.w, heightPx: b.h, jpg: jpg(r.file, tA, name) };
  };
  const g1 = await widthOf('r7a-anton-8', 'Anton', 8), g2 = await widthOf('r7b-inter-8', 'Inter', 8), g3 = await widthOf('r7c-inter-5', 'Inter', 5);
  R.renders.r7 = { sameText: studioWords.slice(0, 3).map((w) => w.text).join(' '), anton8: g1, inter8: g2, inter5: g3, fontWidthRatio: Number((g1.widthPx / g2.widthPx).toFixed(2)), sizeWidthRatio: Number((g2.widthPx / g3.widthPx).toFixed(2)), expectedSizeRatio: 1.6 };
  note('r7', R.renders.r7);
  expect(Math.abs(g1.widthPx - g2.widthPx) / g2.widthPx, 'two fonts at the same size draw the same words at different widths').toBeGreaterThan(0.08);
  expect(R.renders.r7.sizeWidthRatio, 'size 8 against size 5 of the same font: widths in the ratio 8/5').toBeGreaterThan(1.45);
  expect(R.renders.r7.sizeWidthRatio).toBeLessThan(1.75);

  // ---------------------------------------------------------------- R5 safe zone (9:16, TikTok) ---------------------------------------
  await upload(SRC_V); // the same speech on a 9:16 frame: the captions already made for it stay
  await tab('edit');
  if ((await dlg.locator('.csm-word').count()) <= 3) {
    await tab('generate'); await dlg.locator('[data-act="generate"]').click();
    for (const t1 = Date.now(); ;) { await tab('edit').catch(() => {}); if ((await dlg.locator('.csm-word').count().catch(() => 0)) > 3) break; if (Date.now() - t1 > 20 * 60 * 1000) throw new Error('second transcription timeout'); await page.waitForTimeout(3000); }
  }
  const vw = await dlg.locator('.csm-word').evaluateAll((els) => els.map((b) => ({ text: b.textContent.trim(), startMs: Number(b.dataset.ms) })));
  const szV = probeSize(SRC_V);
  await setStyle('fontFamily', 'Inter'); await setStyle('fontSize', 6); await setStyle('positionY', 96); await setStyle('background', false); await setStyle('stroke', true); await setStyle('strokeColor', '#000000'); await setStyle('color', '#ffffff'); await setStyle('highlightColor', '#ffffff');
  await setStyle('safeZone', '');
  const r5a = await render('r5a-no-zone');
  const tV = (vw[1].startMs + 120) / 1000;
  const b5a = drawnBox(grabFrame(r5a.file, tV, szV.W, szV.H), BG);
  await setStyle('safeZone', 'tiktok');
  const r5b = await render('r5b-tiktok');
  const b5b = drawnBox(grabFrame(r5b.file, tV, szV.W, szV.H), BG);
  R.renders.r5 = { frame: `${szV.W}x${szV.H}`, positionY: 0.96, withoutZone: { bottom: b5a?.bottom, top: b5a?.top }, withTikTokZone: { bottom: b5b?.bottom, top: b5b?.top }, tiktokZoneBottomLimit: 0.8, jpg: [jpg(r5a.file, tV, 'r5a-no-zone'), jpg(r5b.file, tV, 'r5b-tiktok')] };
  note('r5', R.renders.r5);
  expect(b5a.bottom, 'without a zone the caption sits at the very bottom').toBeGreaterThan(0.9);
  expect(b5b.bottom, 'with the TikTok zone the caption stays above the lower 20% the app covers').toBeLessThanOrEqual(0.8 + 0.01);

  // ---------------------------------------------------------------- R6 wrapping Chinese, Japanese, Thai, Arabic, Hindi -----------------
  await tab('generate');
  await dlg.locator('[data-import]').setInputFiles(path.join(TMP, 'wrap.srt'));
  await page.waitForTimeout(1500);
  await setStyle('fontFamily', 'Inter'); await setStyle('fontSize', 5); await setStyle('positionY', 60); await setStyle('safeZone', ''); await setStyle('combineMs', 1000); // one page per imported cue, so each language is measured on its own
  const r6 = await render('r6-wrap', { embed: true });
  const langs = [['zh', 0.6], ['ja', 1.6], ['th', 2.6], ['ar', 3.6], ['hi', 4.6]];
  R.renders.r6 = { frame: `${szV.W}x${szV.H}`, heading: r6.heading, languages: {} };
  for (const [l, t] of langs) {
    const fr = grabFrame(r6.file, t, szV.W, szV.H); const b = drawnBox(fr, BG); const rows = textRows(fr, BG, 36, 3);
    R.renders.r6.languages[l] = { t, rows: rows.length, left: Number(b.left.toFixed(3)), right: Number(b.right.toFixed(3)), widthShare: Number((b.right - b.left).toFixed(3)), jpg: jpg(r6.file, t, `r6-wrap-${l}`) };
    expect(b.left, `${l}: inside the left margin`).toBeGreaterThanOrEqual(0.05);
    expect(b.right, `${l}: inside the right margin`).toBeLessThanOrEqual(0.95);
    expect(rows.length, `${l}: a long line wraps onto several lines`).toBeGreaterThanOrEqual(2);
  }
  note('r6', R.renders.r6);

  // ---------------------------------------------------------------- CAP-030 the subtitle track in the file ---------------------------
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', r6.file], { encoding: 'utf8' }));
  const textTrack = probe.streams.find((s) => s.codec_tag_string === 'wvtt');
  const bytes = fs.readFileSync(r6.file);
  R.renders.cap030 = { file: 'r6-wrap.mp4', streams: probe.streams.map((s) => ({ type: s.codec_type, codec: s.codec_name, tag: s.codec_tag_string })), webvttTrack: !!textTrack, headingMentionsTrack: /subtitle track/i.test(r6.heading), cuesInTrack: (fs.readFileSync(r6.file).toString('latin1').match(/vttc/g) || []).length, firstLineTextInFile: bytes.includes(Buffer.from('欢迎来到我们的牙科诊所')), language: textTrack?.tags?.language };
  note('cap030', R.renders.cap030);
  expect(textTrack, 'the MP4 holds a WebVTT subtitle track').toBeTruthy();
  expect(R.renders.cap030.cuesInTrack, 'one subtitle cue per imported line').toBe(5);
  expect(R.renders.cap030.firstLineTextInFile, 'the subtitle text is in the file').toBe(true);

  R.network = { paid: net.paid, hosts: [...net.seen] };
  expect(net.paid, 'no paid request').toEqual([]);
  R.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(OUT, 'captions-studio-results.json'), JSON.stringify(R, null, 2));
  fs.writeFileSync(path.join(OUT, 'captions-studio-log.json'), JSON.stringify(log.slice(-400), null, 2));
});
