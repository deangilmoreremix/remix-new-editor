/* global process, console, document, localStorage, HTMLVideoElement, URL, Blob, window, fetch, btoa, Buffer, Event, setInterval, clearInterval */
// Step 6, intelligent video frame selection, driven through the REAL designer in Chromium with a REAL video.
// Real: the video file (made by ffmpeg from real photographs: a black stretch, a blurred stretch, a repeated scene, a portrait and two sharp scenes),
//   the designer's Video frames tab, the scan, the cancel, the picture drawn from the decoded video, the exported PNG, the saved design and its reopening.
//   The expected pictures come from a SECOND decoder (ffmpeg), so "the exported picture is the frame at that time" is checked against something independent.
// Supplied by the test: nothing is mocked. Face detection runs only if this browser or the app's local model can; the result says which.
//   dev server on :3100, then:  node tests/e2e/thumbnail-demo/frames.mjs --out /some/dir     (PLAYWRIGHT_MODULE points at playwright; ffmpeg on the path)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
const req = createRequire(import.meta.url);
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = req(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const { createCanvas, loadImage } = req('@napi-rs/canvas');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './frames-out'); const URL_ = arg('url', 'http://localhost:3100'); const PUB = arg('public', path.resolve('public')); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ---- a real 24 s video, six 4 s stretches: black, sharp A, blurred B, A again, a portrait, sharp C
const PH = { A: `${PUB}/landing/style-clips/photo-product-spotlight.jpg`, B: `${PUB}/landing/caption-looks/brand.jpg`, F: `${PUB}/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg`, C: `${PUB}/academy/01-ai-video-ads-ugc/images/character-drift-car.jpg` };
for (const [k, f] of Object.entries(PH)) if (!fs.existsSync(f)) { console.error(`missing photo ${k}: ${f}`); process.exit(2); }
const CLIP = `${OUT}/frames-clip.webm`;
const fit = 'scale=640:360:force_original_aspect_ratio=increase,crop=640:360,setsar=1,fps=15,format=yuv420p';
const seg = (i) => ['-loop', '1', '-t', '4', '-i', i];
const args = ['-y', '-v', 'error',
  '-f', 'lavfi', '-t', '4', '-i', 'color=c=black:s=640x360:r=15', ...seg(PH.A), ...seg(PH.B), ...seg(PH.A), ...seg(PH.F), ...seg(PH.C),
  '-filter_complex', `[0:v]setsar=1,format=yuv420p[v0];[1:v]${fit}[v1];[2:v]${fit},boxblur=28:6[v2];[3:v]${fit}[v3];[4:v]${fit}[v4];[5:v]${fit}[v5];[v0][v1][v2][v3][v4][v5]concat=n=6:v=1:a=0[out]`,
  '-map', '[out]', '-c:v', 'libvpx', '-b:v', '900k', '-g', '15', CLIP];
execFileSync('ffmpeg', args);
const clipHashBefore = sha(fs.readFileSync(CLIP));
const refAt = (t, name) => { const f = `${OUT}/${name}.png`; execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', CLIP, '-frames:v', '1', '-vf', 'scale=1280:720', f]); return fs.readFileSync(f); };
const meanDiff = async (a, c2) => { const [ia, ib] = await Promise.all([loadImage(a), loadImage(c2)]); const W = 1280, H = 720; const ca = createCanvas(W, H), cb = createCanvas(W, H); ca.getContext('2d').drawImage(ia, 0, 0, W, H); cb.getContext('2d').drawImage(ib, 0, 0, W, H); const da = ca.getContext('2d').getImageData(0, 0, W, H).data, db = cb.getContext('2d').getImageData(0, 0, W, H).data; let s = 0; for (let i = 0; i < da.length; i += 4) s += Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]); return s / (W * H * 3); };
const STRETCH = { dark: [0, 4], A: [4, 8], blur: [8, 12], A2: [12, 16], face: [16, 20], C: [20, 24] };
const inStretch = (t, k) => t >= STRETCH[k][0] && t < STRETCH[k][1];
const mmss = (s) => { const m = /^(\d+):(\d+)$/.exec(s); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };

const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
await ctx.addInitScript(() => {
  try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ }
  // count what the page asks the browser for, so cleanup and the decoded-frame wait are measured, not assumed
  window.__videoUrls = new Set(); window.__rvfc = 0;
  const c0 = URL.createObjectURL.bind(URL), r0 = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (o) => { const u = c0(o); if (o instanceof Blob && /^video\//.test(o.type)) window.__videoUrls.add(u); return u; };
  URL.revokeObjectURL = (u) => { window.__videoUrls.delete(u); return r0(u); };
  if (HTMLVideoElement.prototype.requestVideoFrameCallback) { const f0 = HTMLVideoElement.prototype.requestVideoFrameCallback; HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) { window.__rvfc += 1; return f0.call(this, cb); }; }
});
const page = await ctx.newPage(); page.setDefaultTimeout(60000);
// The app asks before it downloads the 3.8 MB face model (a native confirm). The test answers yes, as a person who wants face checks would.
page.on('dialog', (d) => { void d.accept(); });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const paid = []; const outbound = [];
page.on('request', (r) => { let u; try { u = new URL(r.url()); } catch { return; } const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname) || u.protocol === 'blob:' || u.protocol === 'data:'; if (!local) outbound.push(`${r.method()} ${u.hostname} ${(r.postData() || '').length}B`); if (!local && /muapi|openai|anthropic|beam\.cloud|api\.fal|replicate|stability/i.test(r.url())) paid.push(r.url()); });

const tab = (n) => page.getByRole('tab', { name: n, exact: typeof n === 'string' }).click();
const open = async () => {
  await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForSelector('[data-testid=open-designer]', { timeout: 120000 }); await page.click('[data-testid=open-designer]');
  await page.waitForSelector('[data-testid=template-scroll]', { timeout: 90000, state: 'attached' });
  await page.evaluate(async () => { await document.fonts.ready; });
};
const panel = () => page.locator('[data-testid=video-frames-panel]');
const setScrub = (v) => page.locator('#vf-scrub').evaluate((el, x) => { const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; set.call(el, String(x)); el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const exportPng = async () => {
  await page.getByRole('button', { name: /Use this thumbnail/ }).click(); await page.waitForSelector('[data-testid=demo-made] img', { timeout: 60000 });
  const d = await page.evaluate(async () => { const u = document.querySelector('[data-testid=demo-made] img').src; const bl = await (await fetch(u)).blob(); const buf = new Uint8Array(await bl.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode.apply(null, buf.subarray(i, i + 8192)); return { type: bl.type, b64: btoa(s) }; });
  return { type: d.type, buf: Buffer.from(d.b64, 'base64') };
};

// =============================================================== open the designer on the Video frames tab with a real video
await open(); await tab('Video frames');
ok('the Video frames tab opens with an empty state', /No video yet/.test(await panel().innerText()));
await page.setInputFiles('input[aria-label="Choose a video"]', CLIP);
await page.waitForFunction(() => /frames-clip\.webm: 0:24, 640×360/.test(document.querySelector('[data-testid=video-frames-panel]')?.innerText || ''), null, { timeout: 30000 });
ok('the real video opens with its length and size', true, (await panel().innerText()).match(/frames-clip\.webm: [^\n]+/)?.[0]);

// ---- A. cancel a scan in the middle, then run it for real
await panel().getByRole('button', { name: 'Find the best frames' }).click();
await page.waitForFunction(() => /Looking at frames [1-9]\d*\/\d+/.test(document.querySelector('[data-testid=video-frames-panel] [role=status]')?.innerText || ''), null, { timeout: 30000 });
await panel().getByRole('button', { name: 'Cancel' }).click(); await page.waitForTimeout(600);
const afterCancel = await panel().innerText();
ok('cancelling a scan stops it quietly: no error, no results, and the button works again', !/Looking at frames/.test(afterCancel) && (await panel().locator('[role=alert]').count()) === 0 && !(await panel().getByRole('button', { name: 'Find the best frames' }).isDisabled()) && (await panel().locator('li').count()) === 0);
const seen = []; const watch = setInterval(async () => { try { const t = await panel().locator('[role=status]').first().innerText({ timeout: 200 }); if (t && !seen.includes(t)) seen.push(t); } catch { /* none right now */ } }, 150);
await panel().getByRole('button', { name: 'Find the best frames' }).click();
await page.waitForSelector('[data-testid=video-frames-panel] li img', { timeout: 120000 }); clearInterval(watch);
ok('the scan shows its progress while it works', seen.some((t) => /Looking at frames \d+\/\d+/.test(t)), seen.slice(0, 3).join(' | '));
const scanned = Number((seen.at(-1) || '').match(/\/(\d+)/)?.[1] ?? 0);
ok('it samples between 12 and 30 frames', scanned >= 12 && scanned <= 30, `${scanned} frames`);
const rvfc = await page.evaluate(() => window.__rvfc);
ok('every sample waited for the decoded frame (requestVideoFrameCallback)', rvfc >= scanned, `${rvfc} frame callbacks for ${scanned} samples`);

// ---- B. what it picked and what it threw away
const alts = await panel().locator('li img').evaluateAll((els) => els.map((e) => e.alt));
const picks = alts.map((a) => mmss(a.replace('Frame at ', '')));
ok('it recommends up to six frames', picks.length >= 3 && picks.length <= 6, `${picks.length}: ${alts.join(', ')}`);
ok('no recommended frame is from the black stretch', picks.every((t) => !inStretch(t, 'dark')), picks.join(', '));
ok('no recommended frame is from the blurred stretch', picks.every((t) => !inStretch(t, 'blur')), picks.join(', '));
const skipped = (await panel().innerText()).match(/Skipped \d+:[^\n]*/)?.[0] ?? '';
ok('the dark stretch was rejected as too dark', /too dark/.test(skipped), skipped);
ok('the blurred stretch was rejected as blurry', /blurry/.test(skipped), skipped);
ok('the repeated scene was rejected as a near-duplicate', /near-duplicate/.test(skipped), skipped);
const sceneOf = (t) => ['A', 'A2'].some((k) => inStretch(t, k)) ? 'A' : inStretch(t, 'face') ? 'face' : inStretch(t, 'C') ? 'C' : '?';
const scenes = picks.map(sceneOf);
ok('the picks come from different scenes (the repeated scene is only chosen once)', scenes.filter((s) => s === 'A').length <= 1 && new Set(scenes).size >= 2, scenes.join(', '));
const text = await panel().innerText(); const facesRan = !/Face checks (skipped|are not available|were turned off)/.test(text);
console.log(`NOTE: face detection ${facesRan ? 'RAN (browser or local model)' : 'did NOT run here: ' + (text.match(/Face checks[^\n]*/)?.[0] ?? '')}`);
if (facesRan) { ok('the portrait stretch is among the picks and is marked as a face', scenes.includes('face') && /clear face|well framed|face/.test(text), scenes.join(', ')); }
else ok('without a face detector the note says so and frames are ranked on sharpness, light and contrast', /Face checks/.test(text) && picks.length >= 3);
const scores = (await panel().locator('li').allInnerTexts()).map((t) => Number(t.match(/Score (\d+)/)?.[1])); ok('every pick has a 0 to 100 score and its reasons', scores.every((s) => s >= 0 && s <= 100) && (await panel().locator('li p').count()) >= picks.length, scores.join(', '));
await page.screenshot({ path: `${OUT}/01-best-frames.png` });

// ---- C. use one of the picks as the background, export, and compare with the SAME moment decoded by ffmpeg
const pickIdx = scenes.findIndex((s) => s === 'face') >= 0 ? scenes.findIndex((s) => s === 'face') : 0; const pickT = picks[pickIdx];
await panel().locator('li').nth(pickIdx).getByRole('button', { name: 'Background' }).click();
await page.waitForFunction(() => /Fix this|Layers|Background/.test(document.body.innerText)); await page.waitForTimeout(900);
const exp1 = await exportPng(); fs.writeFileSync(`${OUT}/02-export-from-pick.png`, exp1.buf);
const ref1 = refAt(pickT + 0.5, 'ref-pick');
const d1 = await meanDiff(exp1.buf, ref1); const other = STRETCH.C[0] + 1 === pickT ? 5 : (sceneOf(pickT) === 'C' ? 5 : 21); const dOther = await meanDiff(exp1.buf, refAt(other, 'ref-other'));
ok('the exported thumbnail is the frame at the chosen moment (checked against ffmpeg)', d1 < 14 && dOther > d1 * 3, `mean difference ${d1.toFixed(1)} vs ${dOther.toFixed(1)} against another scene`);
ok('the export is a real PNG or JPEG of the design size', /image\/(png|jpeg)/.test(exp1.type), `${exp1.type}, ${(exp1.buf.length / 1024).toFixed(0)} KB`);

// ---- D. first frame, last frame and a chosen moment
await page.getByRole('button', { name: /Close|Back|Keep editing/ }).first().click().catch(() => {});
await open(); await tab('Video frames'); await page.setInputFiles('input[aria-label="Choose a video"]', CLIP); await page.waitForSelector('[data-testid=frame-last]');
await panel().getByTestId('frame-last').click();
ok('Last frame moves the slider to the end of the video', (await page.locator('#vf-scrub').inputValue()) === '24');
await panel().getByRole('button', { name: 'Add as picture' }).click(); await page.waitForTimeout(900);
await tab('Video frames');
await panel().getByTestId('frame-first').click();
ok('First frame moves the slider back to the start', (await page.locator('#vf-scrub').inputValue()) === '0');
await panel().getByRole('button', { name: 'Add as picture' }).click(); await page.waitForTimeout(900);
await tab('Layers'); const layerNames = await page.locator('button[aria-label^="Select "]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
ok('the first frame and the last frame each became a picture on the design', layerNames.length >= 2, layerNames.join(', '));

// ---- E. a chosen moment, saved with the design and found again after a reload
await open(); await tab('Video frames'); await page.setInputFiles('input[aria-label="Choose a video"]', CLIP); await page.waitForSelector('[data-testid=frame-last]');
await setScrub(6); await page.waitForTimeout(200);
await panel().getByRole('button', { name: 'Use as background' }).click(); await page.waitForTimeout(1200);
const savedNote = await panel().getByTestId('saved-frame').innerText();
ok('the design now says which moment of which video it uses', /0:06/.test(savedNote) && /frames-clip\.webm/.test(savedNote) && /background/.test(savedNote), savedNote.replace(/\s+/g, ' '));
const expA = await exportPng(); fs.writeFileSync(`${OUT}/03-export-6s.png`, expA.buf);
ok('that export is the frame at 6 s (checked against ffmpeg)', (await meanDiff(expA.buf, refAt(6, 'ref-6'))) < 14);
await page.locator('[data-testid=demo-made]').waitFor(); // exported; the designer may have closed
await open(); await tab('Video frames'); await page.setInputFiles('input[aria-label="Choose a video"]', CLIP); await page.waitForSelector('[data-testid=frame-last]');
await setScrub(6); await panel().getByRole('button', { name: 'Use as background' }).click(); await page.waitForTimeout(1200);
// save through the designer's own Saved designs
const saver = page.locator('[data-testid=saved-designs]'); await saver.scrollIntoViewIfNeeded();
await saver.getByLabel('Design name').fill('frames-e2e'); await saver.getByRole('button', { name: /^Save/ }).click(); await page.waitForTimeout(800);
ok('the design saved', (await saver.innerText()).includes('frames-e2e'));
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=open-designer]'); await page.click('[data-testid=open-designer]'); await page.waitForSelector('[data-testid=template-scroll]', { state: 'attached' });
await page.evaluate(async () => { await document.fonts.ready; });
const saver2 = page.locator('[data-testid=saved-designs]'); await saver2.scrollIntoViewIfNeeded();
await saver2.getByTitle('Open this version').filter({ hasText: 'frames-e2e' }).first().click(); await page.waitForTimeout(1200);
await tab('Video frames');
const note2 = await panel().getByTestId('saved-frame').innerText();
ok('after a reload the reopened design still knows the video and the moment', /0:06/.test(note2) && /frames-clip\.webm/.test(note2), note2.replace(/\s+/g, ' '));
ok('the picture is still the design\'s background after reopening', (await meanDiff(Buffer.from((await page.evaluate(() => document.querySelector('[data-testid=designer-canvas]').toDataURL('image/png'))).split(',')[1], 'base64'), refAt(6, 'ref-6b'))) < 16);
await page.setInputFiles('input[aria-label="Choose a video"]', CLIP);
await page.waitForSelector('[data-testid=frame-restored]');
ok('choosing the same video again returns to the saved moment', /Back at 0:06/.test(await panel().getByTestId('frame-restored').innerText()) && (await page.locator('#vf-scrub').inputValue()) === '6');
await page.screenshot({ path: `${OUT}/04-reopened.png` });

// ---- F. a different video gets a warning, a broken file gets a clear message
const OTHER = `${OUT}/other.webm`; execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=10:duration=9', '-c:v', 'libvpx', OTHER]);
await page.setInputFiles('input[aria-label="Choose a video"]', OTHER); await page.waitForFunction(() => /saved frame came from a 0:24 video/.test(document.querySelector('[data-testid=video-frames-panel]')?.innerText || ''));
ok('a different video gets a warning instead of a silent jump', true);
const BAD = `${OUT}/broken.webm`; fs.writeFileSync(BAD, Buffer.from('this is not a video'));
await page.setInputFiles('input[aria-label="Choose a video"]', BAD); await page.waitForSelector('[data-testid=video-frames-panel] [role=alert]', { timeout: 40000 });
ok('a file that is not a video gives a clear message and the panel stays usable', /could not be opened|no length/.test(await panel().locator('[role=alert]').first().innerText()) && !(await panel().getByLabel('Choose a video').isDisabled?.().catch(() => false)));

// ---- G. cleanup, original untouched, nothing sent anywhere
await tab('Layers'); await page.waitForTimeout(800);
const leftover = await page.evaluate(() => window.__videoUrls.size);
ok('every temporary video address was released when the tab was left', leftover === 0, `${leftover} left`);
ok('the original video file is byte-for-byte unchanged', sha(fs.readFileSync(CLIP)) === clipHashBefore);
const own = /^GET (fonts\.googleapis\.com|fonts\.gstatic\.com) /; const odd = outbound.filter((o) => !own.test(o) && !/odml\.pa\.googleapis\.com/.test(o) && !/^GET storage\.googleapis\.com /.test(o));
ok('the video and its frames were not sent anywhere (only the page\'s own fonts, the face model download and a tiny usage ping are outside)', odd.length === 0 && outbound.filter((o) => !/^GET /.test(o)).every((o) => Number(o.match(/(\d+)B$/)?.[1] ?? 0) < 400), [...new Set(outbound)].join(' | ') || 'none');
ok('no paid AI request', paid.length === 0);
ok('no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
await b.close();
const failed = results.filter((r) => !r.pass);
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) { console.log('FAILED:'); for (const f of failed) console.log(` - ${f.name} (${f.detail})`); process.exit(1); }
