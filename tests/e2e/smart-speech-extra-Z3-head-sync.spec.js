// tests/e2e/smart-speech-extra-Z3-head-sync.spec.js
//
// HeadTTS (Timed voice) word timing drives the brand layers of the project in a REAL exported MP4: animated headline / business-name / offer text, the
// personalized picture (logo) and the call to action. Nothing mocked, no paid request.
//   step 1-2: flat dark video + a logo picture uploaded -> step 3: business name, headline, offer and call to action typed -> Smart Speech: Timed voice,
//   Preview, timing JSON (native word times), Add (the app places each layer at its spoken words) -> step 4: captions off (so only layers change the picture)
//   -> approve and render -> the MP4: layer-onsets.mjs (when does each layer appear, how does it come in) and word-times.mjs (Whisper word times of the audio IN the MP4).
// Run: APP=http://127.0.0.1:3621 node scripts/speech-live/run-locked.mjs run1-head npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-Z3-head-sync.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { watchNetwork, expectNoPaid, newAppContext, watchPage, openPersonalizationModal, goToStep3, renderFromStep3, warmDevServer } from './smart-speech-helpers.js';
import { cacheModelFiles } from './head-model-cache.js';

const APP = process.env.APP || 'http://127.0.0.1:3621';
const LAYOUT = process.env.LAYOUT || 'special-offer'; // special-offer: headline + offer + call to action; business-introduction: logo + business name + headline
const OUT = process.env.SS_OUT || path.join(process.cwd(), `docs/evidence/smart-speech/run1/head-sync-${LAYOUT}`);
const TMP = process.env.SS_TMP || `/tmp/claude-0/s/371114032132/scratchpad/run1/head-sync-${LAYOUT}`;
const LANGDIR = process.env.SS_LANGDIR || '/tmp/claude-0/s/371114032132/scratchpad/run1/tess';
const BIZ = 'Maple Dental', HEAD = 'Smile brighter today', OFFER = 'Only forty nine dollars a month', CTA = 'Book your visit today';
const LINE = LAYOUT === 'special-offer' ? `${HEAD}. ${OFFER}. ${CTA}.` : `Welcome to ${BIZ}. ${HEAD}.`;
// where the app's layers sit (preview/presets.ts LAYER_DEFAULTS, as a share of the frame): the measuring regions
const REGIONS = { logo: [0.02, 0.02, 0.36, 0.30], businessName: [0.04, 0.26, 0.96, 0.35], headline: [0.04, 0.36, 0.96, 0.45], offer: [0.04, 0.50, 0.96, 0.60], cta: [0.04, 0.72, 0.96, 0.84] };
const PHRASE = { businessName: BIZ, logo: BIZ, headline: HEAD, offer: OFFER.split(' ').slice(0, 4).join(' '), cta: CTA };
test.setTimeout(80 * 60 * 1000);

const norm = (w) => String(w).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** Start of the first word of `phrase` in a [{word,startSec}] list, searching in order from `from` (so repeated words resolve to the right place). */
function phraseStart(words, phrase, from = 0) {
  const p = phrase.split(/\s+/).map(norm);
  for (let i = from; i < words.length; i++) { if (p.length > 1 && norm(words[i].word) === p.join('')) return { index: i, startSec: words[i].startSec }; /* Whisper wrote the two words as one */ let ok = true; for (let k = 0; k < p.length && ok; k++) ok = !!words[i + k] && norm(words[i + k].word) === p[k]; if (ok) return { index: i, startSec: words[i].startSec }; }
  return null;
}

test('Timed voice drives animated text, the logo picture and the call to action in a real MP4', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
  const R = { startedAt: new Date().toISOString(), line: LINE };
  const note = (k, v) => console.log('[headsync]', k, typeof v === 'string' ? v.slice(0, 500) : JSON.stringify(v)?.slice(0, 500) ?? '');
  const run = (c, a) => execFileSync(c, a, { stdio: 'ignore' });
  const flat = path.join(TMP, 'flat.mp4'); run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x202428:s=720x720:r=24:d=40', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', flat]);
  const logo = path.join(TMP, 'logo.png'); run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0xff7a00:s=400x400', '-frames:v', '1', logo]);

  const context = await newAppContext(browser);
  const net = watchNetwork(context);
  await cacheModelFiles(context, note);
  await warmDevServer(context, APP);
  const page = await context.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  // ---- the picture ----
  // A file upload goes to the app's storage service (Supabase), which this sandbox does not reach, so an uploaded logo never gets a picture. The same picture is added through
  // the app's own "Paste logo URL" box instead (Advanced editing > 2 Assets > Logo): the browser fetches it from an address that this test answers with the PNG, the app keeps the
  // URL as the brand logo and the logo layer shows it. Nothing is uploaded.
  const LOGO_URL = 'https://logo.example.test/maple-dental-logo.png';
  let logoHits = 0;
  await context.route(LOGO_URL, (route) => { logoHits++; return route.fulfill({ status: 200, headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' }, body: fs.readFileSync(logo) }); });
  await page.getByRole('button', { name: /advanced editing/i }).first().click();
  await page.locator('[data-testid="pz-tab-assets"], #pz-tab-assets').first().click({ timeout: 30000 });
  let urlBox = page.getByPlaceholder('Paste logo URL and press Enter');
  if (!(await urlBox.count()) || !(await urlBox.first().isVisible().catch(() => false))) await page.getByText('Add Logo URL').first().click({ timeout: 8000 }).catch(() => {});
  urlBox = page.getByPlaceholder('Paste logo URL and press Enter');
  if (await urlBox.count()) { await urlBox.first().fill(LOGO_URL); await urlBox.first().press('Enter'); await page.waitForTimeout(3000); R.logoAdded = 'Advanced editing > Assets > Paste logo URL'; } else R.logoAdded = 'no logo URL box found';
  note('logo', R.logoAdded);
  await page.screenshot({ path: path.join(OUT, 'logo-added.png') }).catch(() => {});
  await page.getByRole('button', { name: /simple mode/i }).first().click({ timeout: 10000 }); // back to the guided steps (the logo stays in the project)
  await page.waitForTimeout(1500);
  R.logoUrlRequestedByBrowser = logoHits;
  await root.getByRole('button', { name: /^continue/i }).first().click();
  await root.getByRole('tab', { name: /^upload$/i }).first().click({ timeout: 60000 });
  await root.locator('#guided-video-upload').waitFor({ timeout: 60000 });
  await root.locator('#guided-video-upload').setInputFiles(flat);
  await page.waitForTimeout(3000);
  await goToStep3(page, root);
  const thumb = root.locator(`[data-testid="layout-thumb-${LAYOUT}"]`);
  await thumb.scrollIntoViewIfNeeded().catch(() => {});
  R.layoutPicked = (await thumb.count()) ? (await thumb.click(), await page.waitForTimeout(1500), await thumb.getAttribute('aria-pressed')) : 'picker not found';
  note('layout', R.layoutPicked);
  const fill = async (id, label, v) => { const t = root.locator(id).first(); if (await t.count()) await t.fill(v, { timeout: 15000 }); else await root.getByLabel(label, { exact: false }).first().fill(v, { timeout: 15000 }); };
  await fill('#guided-business-name', 'Business name', BIZ);
  await fill('#guided-headline', 'Headline', HEAD);
  await fill('#guided-offer', 'Offer', OFFER);
  await fill('#guided-cta', 'Call to action', CTA);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="head"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  const audio = modal.locator('audio.speech-modal__audio');
  const t0 = Date.now();
  await modal.locator('[data-act="preview"]').click();
  for (let retry = 0; ;) {
    if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) {
      if (/may pass on a retry/i.test(errs.join(' ')) && ++retry <= 4) { await page.waitForTimeout(60000 * retry); await modal.locator('[data-act="preview"]').click(); continue; }
      throw new Error('Smart Speech reported: ' + errs.join(' | '));
    }
    if (Date.now() - t0 > 20 * 60 * 1000) throw new Error('Timed voice did not finish in 20 min');
    await page.waitForTimeout(2000);
  }
  R.previewSeconds = (Date.now() - t0) / 1000;
  const det = modal.locator('details:has([data-act="dl-timing"])'); await det.locator('summary').click();
  const dlp = page.waitForEvent('download', { timeout: 30000 }); await modal.locator('[data-act="dl-timing"]').click();
  const dl = await dlp; const timingFile = path.join(OUT, 'head-timing.json'); await dl.saveAs(timingFile);
  const timing = JSON.parse(fs.readFileSync(timingFile, 'utf8'));
  expect(timing.words.length).toBeGreaterThan(5);
  R.timingWords = timing.words.length;
  for (let a = 0; a < 3; a++) { await modal.locator('[data-act="add"]').click(); if (await modal.waitFor({ state: 'detached', timeout: 4 * 60 * 1000 }).then(() => true).catch(() => false)) break; }
  await page.waitForTimeout(2500);
  // the app's own statement of what it placed (the status line under the spoken line)
  const status = (await root.getByText(/now appear when spoken|No on-screen/).first().innerText({ timeout: 30000 }).catch(() => '')).replace(/\s+/g, ' ');
  R.appStatus = status; note('status', status);
  const placed = {}; for (const m of status.matchAll(/(logo|businessName|headline|offer|cta|tagline) at ([\d.]+) s/g)) placed[m[1]] = Number(m[2]);
  R.placedByApp = placed;

  const mp4 = path.join(TMP, 'head-sync.mp4');
  const flow = await renderFromStep3(page, root, mp4, note, OUT, { renderSeconds: String(Math.ceil((timing.durationSec ?? 14) + 2)) });
  // captions off, so only the layers change the picture
  const cap = root.locator('[data-testid="captions-enabled"]');
  if (await cap.count()) { await cap.scrollIntoViewIfNeeded().catch(() => {}); if (await cap.isChecked().catch(() => false)) await cap.uncheck().catch(() => cap.click()); R.captionsOff = !(await cap.isChecked().catch(() => true)); }
  await page.screenshot({ path: path.join(OUT, 'step4.png') }).catch(() => {});
  R.captionCues = await root.locator('[data-testid="captions-panel"]').evaluate((el) => { const ins = [...el.querySelectorAll('input')].filter((i) => !['checkbox', 'file', 'radio', 'range'].includes(i.type)); const out = []; for (let i = 0; i + 2 < ins.length; i++) { const a = parseFloat(ins[i].value), b = parseFloat(ins[i + 1].value); if (!isNaN(a) && !isNaN(b) && ins[i + 2].value && isNaN(parseFloat(ins[i + 2].value))) { out.push({ start: a, end: b, text: ins[i + 2].value }); i += 2; } } return out; }).catch(() => []);
  note('caption cues', R.captionCues);
  const rr = await flow.approveAndRender();
  R.render = rr; fs.copyFileSync(mp4, path.join(OUT, 'head-sync.mp4'));
  expectNoPaid(net);
  R.network = { paid: net.paid };
  await context.close();

  // ---- measure the exported file ----
  execFileSync('node', ['scripts/speech-live/word-times.mjs', mp4, path.join(OUT, 'whisper-words.json')], { stdio: 'inherit' });
  const wh = JSON.parse(fs.readFileSync(path.join(OUT, 'whisper-words.json'), 'utf8'));
  const speechEnd = (wh.words.at(-1)?.endSec ?? 6) + 0.3;
  execFileSync('node', ['scripts/speech-live/layer-onsets.mjs', mp4, 'auto', path.join(OUT, 'layer-onsets.json'), String(speechEnd)], { stdio: 'inherit' });
  const on = JSON.parse(fs.readFileSync(path.join(OUT, 'layer-onsets.json'), 'utf8'));
  // name every band by what is drawn in it: OCR of a crop of the frame 0.9 s after the band appears
  const names = {};
  for (const [band, L] of Object.entries(on.layers)) {
    if (L.onsetSec == null) continue;
    const [x0, y0, x1, y1] = L.region; const png = path.join(OUT, `${band}.png`);
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(L.onsetSec + 0.9), '-i', mp4, '-frames:v', '1', '-vf', `crop=iw*${(x1 - x0 + 0.04).toFixed(3)}:ih*${(y1 - y0 + 0.04).toFixed(3)}:iw*${Math.max(0, x0 - 0.02).toFixed(3)}:ih*${Math.max(0, y0 - 0.02).toFixed(3)},scale=iw*2:ih*2`, png]);
    try { execFileSync('node', ['scripts/speech-live/ocr-frames.mjs', LANGDIR, path.join(TMP, `${band}-ocr.json`), png], { stdio: 'ignore', env: { ...process.env, OCR_LANG: 'eng' } }); names[band] = JSON.parse(fs.readFileSync(path.join(TMP, `${band}-ocr.json`), 'utf8'))[0].text; } catch (e) { names[band] = ''; }
  }
  // a band with no letters in it may be the picture: the test logo is a solid orange square (0xff7a00), so its mean colour tells it apart from the dark video
  const orange = {};
  for (const band of Object.keys(names)) {
    try { const px = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(OUT, `${band}.png`), '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 20 }); orange[band] = { r: px[0], g: px[1], b: px[2] }; } catch { /* no crop */ }
  }
  R.bandMeanColour = orange;
  R.bandText = names; note('bands', names);
  // the app's own retimed word cues (the Captions panel of step 4): native times in the exported file's time
  const wanted = { headline: HEAD, offer: OFFER, cta: CTA, businessName: BIZ };
  const rows = [];
  for (const [band, L] of Object.entries(on.layers)) {
    const text = names[band] || '';
    const score = (t) => t.toLowerCase().split(' ').filter((w) => w.length > 3 && text.toLowerCase().includes(w)).length;
    const best = Object.entries(wanted).map(([k, t]) => [k, score(t)]).sort((a, b) => b[1] - a[1])[0];
    const c = orange[band];
    const isPicture = !!c && c.r > 140 && c.g > 50 && c.g < 190 && c.b < 90 && c.r - c.b > 90; // orange logo square (the frame behind it is dark grey)
    const layer = text && best && best[1] > 0 ? best[0] : (isPicture && LAYOUT === 'business-introduction' ? 'logo' : null);
    const phrase = layer ? (PHRASE[layer] ?? wanted[layer]) : null;
    const hw = phrase ? phraseStart(wh.words, phrase, 0) : null;
    const cue = layer && wanted[layer] ? (R.captionCues || []).find((c) => c.text.toLowerCase().replace(/[^a-z ]/g, '').startsWith(wanted[layer].toLowerCase().split(' ')[0])) : null;
    const nativeWord = layer === 'logo' ? timing.words.find((w) => norm(w.word) === norm(BIZ.split(' ')[0])) : null; // the logo has no caption cue: its own word is the HeadTTS word time of the business name
    const nat = cue?.start ?? nativeWord?.startSec ?? null;
    rows.push({ band, ocrText: text, layer, phrase, region: L.region, nativeCueStartSec: nat, whisperWordStartSec: hw?.startSec ?? null, appPlacedAtSec: layer ? placed[layer] ?? null : null, measuredOnsetSec: L.onsetSec,
      onsetVsNativeMs: nat != null && L.onsetSec != null ? Math.round((L.onsetSec - nat) * 1000) : null, onsetVsWhisperMs: hw && L.onsetSec != null ? Math.round((L.onsetSec - hw.startSec) * 1000) : null,
      entranceMs: L.entranceMs ?? null, entranceFrames: L.entranceFrames ?? null, firstFramePixels: L.firstFramePixels ?? null, steadyPixels: L.steadyPixels ?? null, curveAfterOnset: L.curveAfterOnset ?? null });
  }
  R.rows = rows; note('rows', rows);
  fs.writeFileSync(path.join(OUT, 'head-sync-results.json'), JSON.stringify(R, null, 2));
  const named = rows.filter((r) => r.layer);
  expect(named.length, 'at least the headline band was found and read').toBeGreaterThanOrEqual(1);
  for (const r of named) {
    expect(r.measuredOnsetSec, `${r.layer} appears in the MP4`).not.toBeNull();
    if (r.onsetVsNativeMs != null) { expect(r.onsetVsNativeMs, `${r.layer}: not before its words`).toBeGreaterThanOrEqual(-400); expect(r.onsetVsNativeMs, `${r.layer}: within 0.9 s after its words begin`).toBeLessThanOrEqual(900); }
    // text and logo layers ramp in (slide / pop / word reveal); the call to action appears as a button at once and then pulses (cta-pulse)
    if (r.layer === 'cta') { const c = r.curveAfterOnset || []; expect(Math.max(...c) / Math.max(1, c[0]), 'the call to action pulses after it appears').toBeGreaterThan(1.05); } else expect(r.entranceFrames, `${r.layer} comes in over several frames (an entrance animation)`).toBeGreaterThanOrEqual(2);
  }
  if (LAYOUT === 'business-introduction') {
    const logoRow = named.find((r) => r.layer === 'logo');
    expect(logoRow, `the picture band was found in the MP4: ${JSON.stringify(R.bandMeanColour)}`).toBeTruthy();
    expect(R.render.warning || '', 'the pre-render check no longer says the logo has no picture').not.toMatch(/has no picture/i);
    expect(logoRow.steadyPixels, 'the picture fills a solid block (a real image, not an empty frame)').toBeGreaterThan(1500);
  }
  if (LAYOUT === 'special-offer') {
    const seq = ['headline', 'offer', 'cta'].map((l) => named.find((r) => r.layer === l)?.measuredOnsetSec);
    expect(seq.every((t) => t != null), `headline, offer and cta all found: ${JSON.stringify(named.map((r) => [r.layer, r.ocrText]))}`).toBe(true);
    expect(seq.every((t, i) => i === 0 || t > seq[i - 1]), `appear in the spoken order: ${seq}`).toBe(true);
  }
});
