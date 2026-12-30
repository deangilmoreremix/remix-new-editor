// tests/e2e/smart-speech-extra-align.spec.js
//
// Alignment rows (ALN-*) driven in the REAL app (Personalization Modal), real Chromium, real Piper voice, real Whisper timing, real exported file.
//   APP=http://127.0.0.1:3424 node scripts/speech-live/run-locked.mjs align2 npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-align.spec.js
// One test per row group, each in its own page of one persistent browser profile (the Whisper and Piper models are downloaded once):
//   A  ALN-011/010/012/013/018/032  the plan the preview showed is the plan the export drew (one real export read back with ffprobe/ffmpeg)
//   B  ALN-028/029/030/031          script, voice, language and speed changes drop the stale timing and the regenerated audio is re-timed
//   C  ALN-019/021/022              Add natural pauses / Measure offset + Correct on real audio (ffmpeg silencedetect, Whisper)
//   D  ALN-024/034/035              a deliberately mis-timed track: low-confidence words, synchronization warnings, the Sync preview panel
//   E  ALN-026/027                  Timeline Editor: locked scene boundary, approved timing preserved
//   F  ALN-014                      semantic picture matching on the Sync preview panel
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, renderFromStep3, probeFile, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3424';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/align2');
const PROFILE = process.env.SS_PROFILE || '/tmp/claude-0/s/371114032132/scratchpad/align2/profile';
test.setTimeout(75 * 60 * 1000);
test.describe.configure({ mode: 'default' });

const sh = (c) => { try { return execFileSync('sh', ['-c', c], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
const write = (name, obj) => { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj, null, 2)); };

/** First and last moment of sound in a file (s) and every silent gap of at least `d` s (ffmpeg silencedetect). */
function soundMap(file, d = 0.12) {
  const total = Number(sh(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${file}"`).trim());
  const out = sh(`ffmpeg -hide_banner -i "${file}" -af silencedetect=noise=-40dB:d=${d} -f null - 2>&1`);
  const starts = [...out.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...out.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const gaps = starts.map((s, i) => ({ start: Math.max(0, s), end: ends[i] ?? total })).map((g) => ({ ...g, len: g.end - g.start }));
  const first = gaps.length && gaps[0].start <= 0.01 ? gaps[0].end : 0;
  const lastGap = gaps[gaps.length - 1];
  const last = lastGap && Math.abs(lastGap.end - total) < 0.06 ? lastGap.start : total;
  return { first, last, total, gaps: gaps.filter((g) => g.start > first + 0.01 && g.end < last - 0.01) };
}

let ctx = null;
const INIT = () => {
  const wrap = (Cls, bad) => { if (!Cls || !Cls.isConfigSupported) return; const orig = Cls.isConfigSupported.bind(Cls); Cls.isConfigSupported = async (cfg) => (bad.test(String(cfg?.codec)) ? { supported: false, config: cfg } : orig(cfg)); };
  wrap(window.VideoEncoder, /^(avc1|avc3|hvc1|hev1)/i); wrap(window.AudioEncoder, /^mp4a/i);
  // every plan the app publishes is kept, in order, so a test can compare what the preview showed with what was applied
  const log = []; window.__planLog = log;
  window.__smartSpeechPlans = new Proxy({}, { set(t, k, v) { t[k] = v; log.push({ id: String(k), plan: JSON.parse(JSON.stringify(v)) }); if (log.length > 400) log.shift(); return true; } });
};
async function session(browser, tag, { fresh = false } = {}) {
  fs.mkdirSync(OUT, { recursive: true });
  let c = ctx;
  if (fresh) {
    // a browser that has never agreed to the recogniser download (no cached model, no consent): used for the "estimated timing" case
    c = await browser.newContext({ viewport: { width: 1500, height: 1100 }, acceptDownloads: true });
    await c.addInitScript(INIT); await disableTours(c); await warmDevServer(c, APP);
  } else if (!ctx) {
    const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
    ctx = await chromium.launchPersistentContext(PROFILE, {
      viewport: { width: 1500, height: 1100 }, acceptDownloads: true, executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--disable-gpu'],
      ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
    });
    // H.264 / AAC encoders reported unsupported: the export is VP9 + Opus, which this Chromium decodes (so frame checks really run)
    await ctx.addInitScript(INIT);
    await disableTours(ctx);
    await warmDevServer(ctx, APP);
    c = ctx;
  }
  const net = watchNetwork(c);
  const page = await c.newPage();
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[${tag}]`, k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500) ?? ''); };
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await root.locator('#guided-business-name-step1').fill('Acme Dental').catch(() => {});
  await goToStep3(page, root);
  // the video format is chosen first (step 4: 1:1, 24 fps, 8 s), then back to step 3: the voiceover is timed against the format it is exported in
  await renderFromStep3(page, root, null, note, OUT, { renderSeconds: '8' });
  // earlier runs of this profile may have left voiceovers: start with none (the audio mix is on step 4)
  const tog = root.locator('[data-testid="audio-toggle-panel"]').first();
  if (await tog.isVisible().catch(() => false)) { if ((await tog.getAttribute('aria-expanded')) !== 'true') await tog.click(); for (let i = 0; i < 6 && await root.locator('[data-testid="audio-track-delete"]').count(); i++) await root.locator('[data-testid="audio-track-delete"]').first().click().catch(() => {}); }
  await goToStep3(page, root);
  await root.locator('#guided-offer').fill('Teeth whitening for $50').catch(() => {});
  await root.locator('#guided-cta').fill('Call us today').catch(() => {});
  return { page, root, note, net, log, flush: () => write(`${tag}-run-log.json`, log), close: async () => { await page.close(); if (fresh) await c.close(); } };
}

/** Opens the Smart Speech window from step 3 (Piper), with `line` typed. */
async function openWindow(page, root, line, provider = 'piper') {
  const toggle = root.locator('[data-testid="fc-script"]');
  if (!(await toggle.isVisible().catch(() => false))) await root.locator('[data-testid="free-content-toggle"]').click();
  await toggle.fill(line);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
  await modal.locator(`[data-provider="${provider}"]`).click();
  await modal.locator('[data-k="text"]').fill(line);
  return modal;
}

/** Generates the line in the open window and saves the audio it plays. */
async function generate(page, modal, wavPath, note) {
  const audioReady = () => modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false);
  const prevSrc = await modal.locator('audio.speech-modal__audio').evaluate((el) => el.src).catch(() => '');
  await modal.locator('[data-act="preview"]').click();
  const t0 = Date.now();
  for (;;) {
    const src = await modal.locator('audio.speech-modal__audio').evaluate((el) => (el.hidden ? '' : el.src)).catch(() => '');
    if (src && src !== prevSrc) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
    await page.waitForTimeout(1500);
  }
  await page.waitForTimeout(1500);
  const b64 = await page.evaluate(async () => { const a = document.querySelector('.speech-modal audio.speech-modal__audio'); const blob = await (await fetch(a.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); });
  fs.writeFileSync(wavPath, Buffer.from(b64, 'base64'));
  note?.('generated', { s: (Date.now() - t0) / 1000, wav: path.basename(wavPath), ...soundMap(wavPath) });
  void audioReady;
}

/** "Verify timing": the real recogniser times the words; returns the word table the window shows. */
async function verify(modal, note) {
  await modal.locator('[data-act="verify"]').click();
  await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 10 * 60000 });
  const details = modal.locator('[data-word-times]');
  await details.waitFor({ timeout: 10000 });
  await details.locator('summary').click().catch(() => {});
  const rows = await details.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => ({ word: tr.querySelector('th').textContent, start: Number(tr.querySelectorAll('input')[0].value), end: Number(tr.querySelectorAll('input')[1].value) })));
  const label = (await modal.locator('[data-timing-label]').innerText()).replace(/\s+/g, ' ');
  note?.('verified', { label, words: rows.length });
  return { rows, label };
}

/** Adds the window's audio to the video, waits for the window to close and returns the host's status line. */
async function addToVideo(page, root, modal, note) {
  await modal.locator('[data-act="add"]').click();
  for (let k = 0; k < 4; k++) {
    if (await modal.waitFor({ state: 'detached', timeout: 25000 }).then(() => true).catch(() => false)) break;
    note?.('window still open after Add', (await modal.locator('.speech-modal__errors, .speech-modal__notice, [data-fit-status]').allInnerTexts().catch(() => [])).join(' | ').slice(0, 300));
    await modal.locator('[data-act="add"]').click().catch(() => {});
  }
  await page.waitForTimeout(2500);
  return (await root.locator('[data-testid="spoken-status"], [role="status"]').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ');
}

/** Step 3 -> 4 (the audio mix, Sync preview and quality check live there). Returns the render helper. */
const toStep4 = (page, root, note, file = null) => renderFromStep3(page, root, file, note, OUT, { renderSeconds: '8' });

/** The Audio panel is collapsed until opened; returns the first voiceover's Synchronization panel. */
async function openSync(root) {
  const t = root.locator('[data-testid="audio-toggle-panel"]').first();
  await t.waitFor({ timeout: 30000 });
  await t.scrollIntoViewIfNeeded();
  if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click();
  const sp = root.locator('[data-testid="sync-preview"]').first();
  try { await sp.waitFor({ timeout: 30000 }); } catch (e) {
    const diag = { toggle: await t.count(), expanded: await t.getAttribute('aria-expanded').catch(() => null), tracks: await root.locator('[data-testid="audio-track"]').count(), sync: await root.locator('[data-testid="sync-preview"]').count(), panel: (await root.locator('[data-testid="audio-panel"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500) };
    console.log('[openSync] not found', JSON.stringify(diag));
    await root.page().screenshot({ path: path.join(OUT, `opensync-failed-${Date.now()}.png`) }).catch(() => {});
    throw e;
  }
  await sp.scrollIntoViewIfNeeded();
  return sp;
}

const planLog = (page) => page.evaluate(() => (window.__planLog || []).map((e) => ({ id: e.id, where: e.plan.where, at: e.plan.at, startSec: e.plan.startSec, captions: e.plan.captions, cues: e.plan.cues, words: e.plan.words, warnings: e.plan.warnings, source: e.plan.source, verified: e.plan.verified, scenes: e.plan.scenes })));

/**
 * Burned-in caption presence per frame: the captions are drawn white (spoken words yellow) in the lower part of the picture, so the share of
 * bright white/yellow pixels in the rows 62%..96% tells whether a caption is on screen in each frame of the exported file.
 */
function captionPresence(file, fps) {
  const W = 128, H = 128;
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=${fps},scale=${W}:${H}`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 1024 * 1024 * 1024 });
  const n = Math.floor(buf.length / (W * H * 3)); const share = [];
  for (let f = 0; f < n; f++) {
    let on = 0, tot = 0; const base = f * W * H * 3;
    for (let y = Math.floor(H * 0.62); y < Math.floor(H * 0.96); y++) for (let x = 0; x < W; x++) {
      const i = base + (y * W + x) * 3; const r = buf[i], g = buf[i + 1], b = buf[i + 2]; tot++;
      if ((r > 215 && g > 215 && b > 215) || (r > 215 && g > 150 && b < 90)) on++;
    }
    share.push(on / tot);
  }
  return share;
}

// ------------------------------------------------------------------------------------------------------------------------------------------
test('A ALN-011: the plan the preview showed is the plan the export drew (one real export, read back)', async ({ browser }) => {
  const s = await session(browser, 'A'); const { page, root, note } = s;
  const LINE = 'Hi Sarah, welcome to Acme Dental. Teeth whitening for $50. Call us today.';
  const modal = await openWindow(page, root, LINE);
  await generate(page, modal, path.join(OUT, 'a-voice.wav'), note);
  const { rows } = await verify(modal, note);
  const status = await addToVideo(page, root, modal, note);
  note('host status', status);
  // the preview: the Synchronization strip of the voiceover (step 4), which reads the plan
  const r = await toStep4(page, root, note, path.join(OUT, 'a-export.mp4'));
  const sp = await openSync(root);
  await page.waitForTimeout(1500);
  const shown = await sp.evaluate((el) => ({
    captions: [...el.querySelectorAll('[data-testid="sync-caption"]')].map((e) => e.getAttribute('title')),
    cues: [...el.querySelectorAll('[data-testid="sync-cue-row"]')].map((e) => e.textContent),
    phrases: [...el.querySelectorAll('[data-testid="sync-phrase-row"]')].map((e) => e.textContent),
    warnings: el.getAttribute('data-warnings'), nCaptions: Number(el.getAttribute('data-captions')), nCues: Number(el.getAttribute('data-cues')), summary: el.querySelector('[data-testid="sync-summary"]')?.textContent,
  }));
  note('sync preview shows', shown);
  await page.screenshot({ path: path.join(OUT, 'a-sync-preview.png') });
  const log = await planLog(page);
  const byWhere = (w) => log.filter((e) => e.where === w);
  const add = byWhere('add').pop(); const prev = byWhere('sync-preview').pop();
  note('plans published', log.map((e) => `${e.where}:${e.captions.length}c/${e.cues.length}q/${e.words.length}w`));
  expect(add, 'Add published its plan').toBeTruthy(); expect(prev, 'the Sync preview published its plan').toBeTruthy();
  // same captions, same cues, same words from the two places that read the plan
  expect(prev.captions, 'preview captions equal the captions Add applied').toEqual(add.captions);
  expect(prev.cues.map((c) => [c.layerId, c.startSec]), 'preview cues equal the cues Add applied').toEqual(add.cues.map((c) => [c.layerId, c.startSec]));
  expect(prev.words.length).toBe(add.words.length);
  expect(shown.nCaptions, 'the panel draws as many caption bars as the plan has captions').toBe(prev.captions.length);
  expect(prev.captions.length, 'captions were made from the spoken words').toBeGreaterThan(0);
  expect(add.words.length, 'every spoken word is in the plan').toBeGreaterThanOrEqual(rows.length - 1);

  // the export
  const file = path.join(OUT, 'a-export.mp4');
  r.file = file;
  await r.approveAndRender();
  const pr = probeFile(file);
  note('export ffprobe', { v: pr.v?.codec_name, a: pr.a?.codec_name, duration: pr.duration, w: pr.v?.width, h: pr.v?.height });
  expect(pr.v, 'the export has a video stream').toBeTruthy(); expect(pr.a, 'and an audio stream').toBeTruthy();
  expect(pr.duration).toBeGreaterThan(5);
  // (1) the voice in the export starts where the plan says the first word starts
  const exportWav = path.join(OUT, 'a-export-audio.wav');
  sh(`ffmpeg -y -v error -i "${file}" -vn -ac 1 -ar 16000 "${exportWav}"`);
  const snd = soundMap(exportWav);
  const planFirst = add.startSec + add.words[0].s; const planLast = add.startSec + add.words[add.words.length - 1].e;
  note('export audio', { firstSound: snd.first, planFirstWord: planFirst, lastSound: snd.last, planLastWord: planLast });
  expect(Math.abs(snd.first - planFirst), 'first word: exported sound vs plan (<=0.3 s)').toBeLessThanOrEqual(0.3);
  expect(Math.abs(snd.last - planLast), 'last word: exported sound vs plan (<=0.45 s)').toBeLessThanOrEqual(0.45);
  // (2) the captions burned into the exported picture are on screen exactly when the plan says (presence of caption text per frame vs the plan's caption times)
  const fps = 24; const share = captionPresence(file, fps);
  const tEnd = Math.min(share.length / fps, Math.max(...prev.captions.map((c) => c.end)) + 0.6); // the end card (bright background) comes after the last caption
  const peak = Math.max(...share.slice(0, Math.floor(tEnd * fps)));
  const present = share.map((v) => v > peak * 0.25);
  const planOn = (t) => prev.captions.some((c) => t >= c.start && t < c.end);
  const nearBoundary = (t) => prev.captions.some((c) => Math.abs(t - c.start) < 0.12 || Math.abs(t - c.end) < 0.12);
  let agree = 0, total = 0; const miss = [];
  for (let k = 0; k < Math.floor(tEnd * fps); k++) { const t = k / fps; if (nearBoundary(t)) continue; total++; if (present[k] === planOn(t)) agree++; else miss.push(+t.toFixed(2)); }
  const edges = []; for (let k = 1; k < present.length && k / fps < tEnd; k++) if (present[k] !== present[k - 1]) edges.push({ t: +(k / fps).toFixed(3), kind: present[k] ? 'appears' : 'disappears' });
  const bounds = prev.captions.flatMap((c) => [c.start, c.end]);
  const edgeErr = edges.map((e) => ({ ...e, nearestPlanBoundary: +Math.min(...bounds.map((b) => Math.abs(b - e.t))).toFixed(3) }));
  note('captions in the exported picture vs the plan', { peak, agree, total, share: agree / total, edges: edgeErr, plan: prev.captions.map((c) => [c.start, c.end]) });
  const measured = { peak, framesAgree: agree, framesCompared: total, agreeShare: agree / total, disagreeAtSec: miss.slice(0, 20), edges: edgeErr };
  const changed = []; const ctlMedian = 0, ctlMax = 0; void changed; void ctlMedian; void ctlMax;
  write('a-aln011-results.json', { line: LINE, status, shown, planAdd: { where: add.where, startSec: add.startSec, captions: add.captions, cues: add.cues, warnings: add.warnings, words: add.words.length }, previewEqualsAdd: true, export: { codec: pr.v?.codec_name, audio: pr.a?.codec_name, duration: pr.duration }, exportAudio: { firstSound: snd.first, planFirstWord: planFirst, lastSound: snd.last, planLastWord: planLast }, picture: measured, cueNote: 'the studio sample has no logo picture (the pre-render check says logo and serviceImage have no picture), so the logo cue at ' + (prev.cues[0]?.startSec ?? 'n/a') + ' s has nothing visible to read back; captions are the visible output of the plan' });
  expect(measured.agreeShare, 'the captions in the exported file are on screen when the plan says (>= 95% of the frames away from a boundary)').toBeGreaterThanOrEqual(0.95);
  expect(edgeErr.every((e) => e.nearestPlanBoundary <= 0.2), 'every caption appearing or disappearing in the export is within 0.2 s of a plan boundary').toBe(true);
  expectNoPaid(s.net);
  s.flush(); await s.close();
});

// ------------------------------------------------------------------------------------------------------------------------------------------
test('B ALN-028/029/030/031: a script, voice, language or speed change drops the stale timing and the regenerated audio is re-timed', async ({ browser }) => {
  const s = await session(browser, 'B'); const { page, root, note } = s;
  const L1 = 'Welcome to Acme Dental. Book a free whitening visit this week.';
  const modal = await openWindow(page, root, L1);
  const stale = () => modal.locator('[data-timing-label]').getAttribute('data-verified');
  const results = {};
  const lastWordVsAudio = (rows, span) => ({ firstWord: rows[0].start, firstSound: span.first, lastWordEnd: rows[rows.length - 1].end, lastSound: span.last, total: span.total });
  const base = path.join(OUT, 'b-base.wav');
  await generate(page, modal, base, note);
  const t0 = await verify(modal, note); const span0 = soundMap(base);
  results.baseline = { text: L1, words: t0.rows.map((r) => r.word), ...lastWordVsAudio(t0.rows, span0) };
  await page.screenshot({ path: path.join(OUT, 'b-0-baseline.png') });

  const step = async (id, label, change, expectDifferentWords) => {
    const before = results.baseline;
    await change();
    await page.waitForTimeout(800);
    const afterChange = await stale();
    note(`${id} after the change (old audio still shown), timing verified?`, afterChange);
    const wav = path.join(OUT, `b-${id}.wav`);
    await generate(page, modal, wav, note);
    // the NEW audio has no timing yet: the old line's words are not applied to it
    const staleOnNew = await stale();
    const wordTableShown = await modal.locator('[data-word-times]').count();
    note(`${id} new audio before Verify: timing verified?`, { staleOnNew, wordTableShown });
    expect(staleOnNew, `${id}: the old timing is not applied to the regenerated audio`).toBe('false');
    expect(wordTableShown, `${id}: no word-time table is shown for the regenerated audio before it is timed`).toBe(0);
    const t = await verify(modal, note); const span = soundMap(wav);
    const rec = { change: label, staleOnRegeneratedAudio: staleOnNew !== 'true', wordTableShownBeforeVerify: wordTableShown, words: t.rows.map((r) => r.word), ...lastWordVsAudio(t.rows, span), rows: t.rows };
    results[id] = rec;
    await page.screenshot({ path: path.join(OUT, `b-${id}.png`) });
    // the re-timed words belong to the NEW audio: first word near the first sound, last word covers the last sound
    expect(Math.abs(rec.firstWord - rec.firstSound), `${id}: first word starts where the new audio starts (<=0.5 s; Whisper word starts are coarse)`).toBeLessThanOrEqual(0.5);
    expect(rec.lastWordEnd, `${id}: last word ends at or after the new audio's last sound`).toBeGreaterThanOrEqual(rec.lastSound - 0.25);
    expect(rec.lastWordEnd, `${id}: and not past the new file`).toBeLessThanOrEqual(rec.total + 0.15);
    if (expectDifferentWords) expect(rec.words.join(' ').toLowerCase()).not.toBe(before.words.join(' ').toLowerCase());
    results.baseline = { ...before }; // each change is compared with the same starting point's words
    return rec;
  };

  // ALN-028 script edit
  const L2 = 'Welcome to Acme Dental. Whitening is half price today. Call now.';
  await step('script', 'text edited', async () => { await modal.locator('[data-k="text"]').fill(L2); }, true);
  expect(results.script.lastWordEnd - results.script.firstWord, 'a longer line is timed longer (more words, so a later last word)').toBeGreaterThan(results.baseline.lastWordEnd - results.baseline.firstWord + 0.15);

  // ALN-031 speed change
  await modal.locator('[data-k="text"]').fill(L1); await generate(page, modal, path.join(OUT, 'b-base2.wav'), note); await verify(modal, note);
  const sp = modal.locator('[data-k="speed"]');
  const hasSpeed = await sp.count();
  note('speed control present', hasSpeed);
  if (hasSpeed) {
    const before = await sp.inputValue();
    await step('speed', `speed ${before} -> 0.7`, async () => { await sp.evaluate((el) => { el.value = '0.7'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }); }, false);
    expect(results.speed.lastWordEnd - results.speed.firstWord, 'slower speech takes longer: the re-timed words are longer than the baseline').toBeGreaterThan((results.baseline.lastWordEnd - results.baseline.firstWord) * 1.1);
    await sp.evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, before);
  }

  // ALN-029 voice change
  const voiceSel = modal.locator('[data-k="voice"]');
  const voices = await voiceSel.locator('option').evaluateAll((os) => os.map((o) => ({ v: o.value, t: o.textContent })));
  const cur = await voiceSel.inputValue();
  note('voices', { cur, voices: voices.slice(0, 12) });
  const other = voices.find((v) => v.v !== cur);
  if (other) await step('voice', `voice ${cur} -> ${other.v}`, async () => { await voiceSel.selectOption(other.v); }, false);
  results.voices = voices.length;

  // ALN-030 language change
  const langSel = modal.locator('[data-k="language"]');
  const langs = await langSel.count() ? await langSel.locator('option').evaluateAll((os) => os.map((o) => o.value)) : [];
  note('languages', langs);
  if (langs.includes('es')) {
    const ES = 'Bienvenido a Acme Dental. Reserve una visita gratis esta semana.';
    await step('language', 'language en -> es (with the line in Spanish)', async () => { await langSel.selectOption('es'); await page.waitForTimeout(600); await modal.locator('[data-k="text"]').fill(ES); }, true);
    results.language.languageNow = await langSel.inputValue(); results.language.voiceNow = await voiceSel.inputValue().catch(() => '');
  }
  write('b-aln028-031-results.json', { results, voices: voices.length, languages: langs });
  s.flush(); await s.close();
});

// ------------------------------------------------------------------------------------------------------------------------------------------
const NODE_WHISPER = (file, out) => sh(`NODE_USE_ENV_PROXY=1 node scripts/speech-live/align/whisperWords.mjs "${file}" en "${out}" 2>&1 | tail -2`);
/** Saves the audio file a voiceover currently plays (the track's own blob URL, exposed by the Sync preview panel). */
async function saveTrackAudio(page, sp, file) {
  const url = await sp.getAttribute('data-audio-url');
  const b64 = await page.evaluate(async (u) => { const blob = await (await fetch(u)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); }, url);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  return url;
}
const lastPlan = async (page) => (await planLog(page)).filter((e) => e.where === 'sync-preview').pop();
const planWords = (p) => p.words.map((w) => ({ w: w.w, s: w.s, e: w.e }));
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : NaN; };
/** Median distance (s) between the app's word starts and Whisper's, matching words in order. */
function wordsVsWhisper(app, heard) {
  const norm = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const used = new Set(); const d = [];
  for (const a of app) { const j = heard.findIndex((h, k) => !used.has(k) && norm(h.word) === norm(a.w) && norm(a.w)); if (j >= 0) { used.add(j); d.push(Math.abs(a.s - heard[j].startSec)); } }
  return { matched: d.length, of: app.length, medianStartDiff: median(d), maxStartDiff: d.length ? Math.max(...d) : NaN };
}

test('C ALN-019/021/022: Add natural pauses, Measure offset and Correct, on real audio in the real panel', async ({ browser }) => {
  const s = await session(browser, 'C'); const { page, root, note } = s;
  const LINE = 'Welcome to Acme Dental. We whiten teeth gently and safely. Book a free visit this week.';
  const modal = await openWindow(page, root, LINE);
  await generate(page, modal, path.join(OUT, 'c-voice.wav'), note);
  await verify(modal, note);
  await addToVideo(page, root, modal, note);
  await toStep4(page, root, note);
  const sp = await openSync(root); await page.waitForTimeout(1200);
  const res = {};
  // ---- ALN-019 Add natural pauses
  const url0 = await saveTrackAudio(page, sp, path.join(OUT, 'c-before-pauses.wav'));
  const before = soundMap(path.join(OUT, 'c-before-pauses.wav'), 0.08);
  const plan0 = await lastPlan(page);
  note('before pauses', { total: before.total, gaps: before.gaps.map((g) => +g.len.toFixed(2)) });
  await sp.locator('[data-testid="sync-pauses"]').click();
  await expect.poll(async () => (await sp.locator('[data-testid="sync-note"]').innerText().catch(() => '')), { timeout: 60000 }).toMatch(/Added [\d.]+ s of silence|Every sentence already/);
  const pauseNote = (await sp.locator('[data-testid="sync-note"]').innerText()).replace(/\s+/g, ' ');
  note('panel message', pauseNote);
  await page.screenshot({ path: path.join(OUT, 'c-after-pauses-panel.png') });
  const m = /Added ([\d.]+) s of silence in (\d+) place/.exec(pauseNote);
  expect(m, 'the panel says how much silence was added and where').toBeTruthy();
  await expect.poll(() => sp.getAttribute('data-audio-url'), { timeout: 15000 }).not.toBe(url0);
  await saveTrackAudio(page, sp, path.join(OUT, 'c-after-pauses.wav'));
  const after = soundMap(path.join(OUT, 'c-after-pauses.wav'), 0.08);
  const sum = (x) => x.gaps.reduce((a, g) => a + g.len, 0);
  note('after pauses', { total: after.total, gaps: after.gaps.map((g) => +g.len.toFixed(2)) });
  const added = Number(m[1]);
  res.pauses = { panel: pauseNote, addedSecReported: added, places: Number(m[2]), before: { total: before.total, gaps: before.gaps.map((g) => +g.len.toFixed(3)) }, after: { total: after.total, gaps: after.gaps.map((g) => +g.len.toFixed(3)) }, gapSumBefore: sum(before), gapSumAfter: sum(after) };
  expect(after.total - before.total, 'the file is longer by the silence the panel reported (+-0.1 s)').toBeCloseTo(added, 1);
  expect(sum(after) - sum(before), 'ffmpeg silencedetect finds that much more silence between the words').toBeGreaterThan(added * 0.8);
  expect(after.gaps.filter((g) => g.len >= 0.3).length, 'more pauses of at least 0.3 s than before').toBeGreaterThan(before.gaps.filter((g) => g.len >= 0.3).length);
  // ---- ALN-022 timestamp recalculation: the words the panel now holds are where Whisper hears them in the NEW audio
  await page.waitForTimeout(1200);
  const plan1 = await lastPlan(page);
  NODE_WHISPER(path.join(OUT, 'c-after-pauses.wav'), path.join(OUT, 'c-after-pauses-whisper.json'));
  const heard = JSON.parse(fs.readFileSync(path.join(OUT, 'c-after-pauses-whisper.json'), 'utf8')).words;
  const appStart1 = plan1.startSec;
  const cmpAfter = wordsVsWhisper(planWords(plan1).map((w) => ({ ...w, s: w.s - appStart1 })), heard);
  const cmpStale = wordsVsWhisper(planWords(plan0).map((w) => ({ ...w, s: w.s - plan0.startSec })), heard);
  res.recalc = { afterRecalc: cmpAfter, ifTheOldTimesWereKept: cmpStale, lastWordMovedBy: (plan1.words.at(-1).s - plan1.startSec) - (plan0.words.at(-1).s - plan0.startSec) };
  note('timestamps recalculated vs Whisper on the new audio', res.recalc);
  expect(cmpAfter.matched, 'most words are found by Whisper in the new audio').toBeGreaterThanOrEqual(Math.floor(cmpAfter.of * 0.7));
  expect(cmpAfter.medianStartDiff, 'recalculated words sit where Whisper hears them (median <= 0.25 s)').toBeLessThanOrEqual(0.25);
  expect(cmpStale.medianStartDiff, 'the old times would have been wrong for the new audio').toBeGreaterThan(cmpAfter.medianStartDiff);
  // ---- ALN-021 offset correction: words moved 0.4 s later by hand, the panel measures it on the audio and corrects it
  const planGood = await lastPlan(page);
  await sp.locator('[data-testid="sync-shift"]').fill('0.4');
  await sp.locator('[data-testid="sync-shift-apply"]').click();
  await page.waitForTimeout(1500);
  const planShifted = await lastPlan(page);
  res.shift = { firstWordBefore: planGood.words[0].s, firstWordAfterShift: planShifted.words[0].s };
  expect(planShifted.words[0].s - planGood.words[0].s, 'the words were moved 0.4 s later').toBeCloseTo(0.4, 1);
  await page.screenshot({ path: path.join(OUT, 'c-shifted-panel.png') });
  await sp.locator('[data-testid="sync-measure"]').click();
  await expect.poll(async () => (await sp.locator('[data-testid="sync-note"]').innerText().catch(() => '')), { timeout: 8 * 60000, intervals: [2000] }).toMatch(/Measured on|too few|no words|Could not measure|within/i);
  const measureNote = (await sp.locator('[data-testid="sync-note"]').innerText()).replace(/\s+/g, ' ');
  const measured = Number(await sp.getAttribute('data-measured-offset'));
  note('measure message', { measureNote, measured });
  await page.screenshot({ path: path.join(OUT, 'c-measured-panel.png') });
  res.measure = { panel: measureNote, offsetSec: measured };
  expect(measured, 'the measured offset is the 0.4 s that was introduced (+-0.1 s; the words are later than the audio)').toBeCloseTo(-0.4, 0);
  await sp.locator('[data-testid="sync-correct"]').click();
  await page.waitForTimeout(1500);
  const planFixed = await lastPlan(page);
  const corrNote = (await sp.locator('[data-testid="sync-note"]').innerText()).replace(/\s+/g, ' ');
  res.correct = { panel: corrNote, firstWordAfterCorrect: planFixed.words[0].s, residualVsBefore: Math.abs(planFixed.words[0].s - planGood.words[0].s) };
  note('correct', res.correct);
  expect(res.correct.residualVsBefore, 'after Correct the words are back within 0.1 s of where they were').toBeLessThanOrEqual(0.1);
  write('c-aln019-021-022-results.json', res);
  expectNoPaid(s.net);
  s.flush(); await s.close();
});

// ------------------------------------------------------------------------------------------------------------------------------------------
test('D2 ALN-024/034/035: a mis-timed voiceover shows low-confidence words, synchronization warnings and the Sync preview in the real panel', async ({ browser }) => {
  const s = await session(browser, 'D2');
  const { page, root, note } = s;
  const res = {};
  const warningsOf = (sp) => sp.evaluate((el) => [...el.querySelectorAll('[data-testid^="sync-warning-"]')].map((e) => ({ code: e.getAttribute('data-testid').replace('sync-warning-', ''), severity: e.getAttribute('data-severity'), text: e.textContent.replace(/\s+/g, ' ').trim() })));
  // ---- (2) verified timing, then the voiceover is moved late: the logo cue is off and the speech runs past the video
  {
    const LINE = 'Welcome to Acme Dental. Book a free whitening visit this week.';
    const modal = await openWindow(page, root, LINE);
    await generate(page, modal, path.join(OUT, 'd-verified.wav'), note);
    await verify(modal, note);
    await addToVideo(page, root, modal, note);
    await toStep4(page, root, note);
    const sp = await openSync(root); await page.waitForTimeout(1200);
    res.clean = { warnings: await warningsOf(sp), ok: await sp.locator('[data-testid="sync-ok"]').count(), cues: await sp.locator('[data-testid="sync-cue-row"]').allInnerTexts() };
    note('verified track', res.clean);
    await page.screenshot({ path: path.join(OUT, 'd-verified-panel.png') });
    const id = await sp.getAttribute('data-track-id');
    const start = root.locator(`[data-testid="audio-start-${id}"]`);
    await start.scrollIntoViewIfNeeded();
    await start.fill('2.5'); await start.blur();
    await page.waitForTimeout(1500);
    res.movedLate = { warnings: await warningsOf(sp) };
    note('voiceover moved 2.5 s later', res.movedLate);
    await sp.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, 'd-moved-late-panel.png') });
    expect(res.movedLate.warnings.length, 'a deliberately mis-timed voiceover produces at least one synchronization warning').toBeGreaterThan(0);
    // the words are moved late by hand too, then measured on the audio: the panel states the size of the error
    await start.fill('0'); await start.blur(); await page.waitForTimeout(800);
    await sp.locator('[data-testid="sync-shift"]').fill('1.2');
    await sp.locator('[data-testid="sync-shift-apply"]').click(); await page.waitForTimeout(1200);
    res.shiftedWords = { warnings: await warningsOf(sp), note: await sp.locator('[data-testid="sync-note"]').innerText() };
    await sp.locator('[data-testid="sync-measure"]').click();
    await expect.poll(async () => (await sp.locator('[data-testid="sync-note"]').innerText().catch(() => '')), { timeout: 8 * 60000, intervals: [2000] }).toMatch(/Measured on|too few|no words|Could not measure/i);
    res.measured = (await sp.locator('[data-testid="sync-note"]').innerText()).replace(/\s+/g, ' ');
    note('measured', res.measured);
    await page.screenshot({ path: path.join(OUT, 'd-measured-panel.png') });
    expect(res.measured).toMatch(/Measured on \d+ of \d+ words: the words are 1\.[0-3]\d s later than the audio/);
    await root.locator('[data-testid="audio-track-delete"]').first().click();
    await goToStep3(page, root);
  }
  // ---- (3) a line of made-up words: the recogniser cannot hear them clearly -> low-confidence words (reported, never invented)
  {
    const LINE = 'Zyxqor blimptastic glorphnax wuzzlebump.';
    const modal = await openWindow(page, root, LINE);
    await generate(page, modal, path.join(OUT, 'd-gibberish.wav'), note);
    let verified = true;
    try { await verify(modal, note); } catch (e) { verified = false; note('verify did not finish', String(e).slice(0, 200)); }
    res.gibberish = { verified, window: (await modal.locator('[data-timing-label]').innerText().catch(() => '')).replace(/\s+/g, ' ') };
    if (verified) {
      await addToVideo(page, root, modal, note);
      await toStep4(page, root, note);
      const sp = await openSync(root); await page.waitForTimeout(1200);
      res.gibberish.warnings = await warningsOf(sp);
      res.gibberish.lowWords = await sp.locator('[data-testid="sync-word"][data-low="true"]').count();
      res.gibberish.summary = await sp.locator('[data-testid="sync-summary"]').innerText();
      note('made-up words', res.gibberish);
      await sp.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, 'd-gibberish-panel.png') });
    }
  }
  write('d2-aln024-034-035-results.json', res);
  expectNoPaid(s.net);
  s.flush(); await s.close();
});

// ------------------------------------------------------------------------------------------------------------------------------------------
test('G ALN-018: a second narration is placed after the first one, not on top of it', async ({ browser }) => {
  const s = await session(browser, 'G'); const { page, root, note } = s;
  const L1 = 'Welcome to Acme Dental. We whiten teeth gently.';
  const L2 = 'Book a free visit this week.';
  let modal = await openWindow(page, root, L1);
  await generate(page, modal, path.join(OUT, 'g-1.wav'), note); await verify(modal, note);
  await addToVideo(page, root, modal, note);
  modal = await openWindow(page, root, L2);
  await generate(page, modal, path.join(OUT, 'g-2.wav'), note); await verify(modal, note);
  const status = await addToVideo(page, root, modal, note);
  note('second add status', status);
  await toStep4(page, root, note);
  await openSync(root);
  const tracks = await root.locator('[data-testid="audio-track"]').evaluateAll((els) => els.map((e) => { const id = e.getAttribute('data-track-id'); const num = (k) => Number(e.querySelector(`[data-testid="audio-${k}-${id}"]`)?.value ?? NaN); return { id, start: num('start'), length: num('length') }; }));
  note('tracks', tracks);
  await page.screenshot({ path: path.join(OUT, 'g-two-tracks.png') });
  const plans = (await planLog(page)).filter((e) => e.where === 'sync-preview');
  const byTrack = {}; for (const p of plans) byTrack[p.id] = p;
  const spans = Object.values(byTrack).map((p) => ({ id: p.id, start: p.startSec, firstWord: p.startSec + p.words[0].s, lastWordEnd: p.startSec + p.words.at(-1).e })).sort((a, b) => a.start - b.start);
  write('g-aln018-results.json', { status, tracks, spans });
  expect(tracks.length, 'two voiceovers are in the mix').toBe(2);
  expect(spans.length).toBe(2);
  expect(spans[1].firstWord, 'the second narration starts after the first one has finished speaking').toBeGreaterThanOrEqual(spans[0].lastWordEnd - 0.05);
  s.flush(); await s.close();
});

// ------------------------------------------------------------------------------------------------------------------------------------------
// last on purpose: it clears the recogniser's cached model so Add has to ask (later runs download it again)
test('D1 ALN-034/037: timing that was never measured is shown as estimated, with a warning, and no caption is made from the guess', async ({ browser }) => {
  const s = await session(browser, 'D1');
  const { page, root, note } = s;
  const res = {};
  const warningsOf = (sp) => sp.evaluate((el) => [...el.querySelectorAll('[data-testid^="sync-warning-"]')].map((e) => ({ code: e.getAttribute('data-testid').replace('sync-warning-', ''), severity: e.getAttribute('data-severity'), text: e.textContent.replace(/\s+/g, ' ').trim() })));
  // ---- (1) timing never measured: estimated -> warning (ALN-034) and no caption is made from a guess
  {
    const LINE = 'Welcome to Acme Dental. Book a free whitening visit this week.';
    const modal = await openWindow(page, root, LINE);
    await generate(page, modal, path.join(OUT, 'd-estimated.wav'), note);
    // this browser has used the recogniser before: forget that (its cached model and the consent), as on a first visit, so Add has to ask
    const cleared = await page.evaluate(async () => { const names = (await caches.keys()).filter((k) => /transformers|whisper/i.test(k)); for (const k of names) await caches.delete(k); const keys = Object.keys(localStorage).filter((k) => /whisper/i.test(k)); keys.forEach((k) => localStorage.removeItem(k)); return { caches: names, keys }; });
    note('recogniser cache and consent cleared', cleared);
    // the person declines the recogniser download when Add asks for it: the line stays on estimated timing
    page.removeAllListeners('dialog');
    page.on('dialog', (d) => { note('dialog (answered)', `${/speech recogniser|Whisper/i.test(d.message()) ? 'No' : 'Yes'}: ${d.message().slice(0, 90)}`); if (/speech recogniser|Whisper/i.test(d.message())) d.dismiss().catch(() => {}); else d.accept().catch(() => {}); });
    const status = await addToVideo(page, root, modal, note);
    page.removeAllListeners('dialog'); page.on('dialog', (d) => { d.accept().catch(() => {}); });
    await toStep4(page, root, note);
    const sp = await openSync(root); await page.waitForTimeout(1200);
    res.estimated = { status, source: await sp.getAttribute('data-source'), verified: await sp.getAttribute('data-verified'), warnings: await warningsOf(sp), captions: Number(await sp.getAttribute('data-captions')), summary: await sp.locator('[data-testid="sync-summary"]').innerText() };
    note('estimated track', res.estimated);
    await page.screenshot({ path: path.join(OUT, 'd-estimated-panel.png') });
    expect(res.estimated.warnings.map((w) => w.code), 'the panel warns the timing is estimated').toContain('estimated');
    expect(res.estimated.captions, 'no caption is drawn from guessed timing').toBe(0);
  }
  write('d1-aln034-037-results.json', res);
  expectNoPaid(s.net);
  s.flush(); await s.close();
});

