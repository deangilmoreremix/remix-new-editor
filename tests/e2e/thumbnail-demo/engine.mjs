/* global process, console, window, document */
// Step 1 of the thumbnail enhancement, in a REAL browser: Video Outreach and the Thumbnail Designer draw through ONE engine.
//   A. The same design, contact and settings from Outreach (renderThumbnail) and from the designer (compileOutreach + exportProject)
//      decode to visually equivalent pictures.
//   B. The render worker (OffscreenCanvas) gives the same pixels as drawing on the page, and does not block the page.
//   C. GIFs from both interfaces are valid, loop, and their first frame equals the still. Frames come from a REAL video.
//   D. The shared video code ends (no hang) when a seek can never finish.
//   node tests/e2e/thumbnail-demo/engine.mjs --out /some/dir      (PLAYWRIGHT_MODULE points at playwright; dev server on :3100)
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './engine-out'); const URL_ = arg('url', 'http://localhost:3100'); fs.mkdirSync(OUT, { recursive: true });
const CLIP = 'public/__engine-clip.webm';
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=12:duration=6', '-c:v', 'libvpx', '-b:v', '600k', CLIP]);
const base = 'src/features/personalization/components/social-publishing/thumbnail/designer';
const b = await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}); const page = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
// The dev server hands a ?worker_file TypeScript worker out unstripped (the repo's own media.worker.ts has the same limit; the production build
// strips it through vite.config worker.plugins). Serve the worker module the way the build does, so the REAL worker code is what runs.
await page.route('**/personalized/renderWorker.ts?worker_file*', async (route) => {
  const plain = route.request().url().split('?')[0];
  const res = await page.context().request.get(plain);
  await route.fulfill({ status: 200, contentType: 'text/javascript', body: await res.text() });
});
await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
const R = {};
try {
  R.engine = await page.evaluate(async ({ base }) => {
    const P = await import(`/${base}/personalized/index.ts`); const X = await import(`/${base}/exportImage.ts`);
    const O = await import('/src/lib/outreach/thumbnail.js'); const C = await import('/src/lib/thumbnailCore/index.js');
    await P.ensureTemplateFonts();
    const logo = await C.loadImage('/icon-512.png'); const site = await C.loadImage('/landing-previews/app-window.jpg');
    const pres = await C.loadImage('/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg');
    const frame = C.makeCanvas(960, 540); const fctx = C.get2d(frame); const s = Math.max(960 / pres.naturalWidth, 540 / pres.naturalHeight);
    fctx.drawImage(pres, (960 - pres.naturalWidth * s) / 2, (540 - pres.naturalHeight * s) / 2, pres.naturalWidth * s, pres.naturalHeight * s);
    const px = async (blob) => { const bm = await createImageBitmap(blob); const c = C.makeCanvas(bm.width, bm.height); const x = C.get2d(c, { willReadFrequently: true }); x.drawImage(bm, 0, 0); return { w: bm.width, h: bm.height, d: x.getImageData(0, 0, bm.width, bm.height).data }; };
    const diff = (a, b2) => { if (a.w !== b2.w || a.h !== b2.h) return { sameSize: false }; let sum = 0, max = 0, bad = 0, n = a.w * a.h; for (let i = 0; i < a.d.length; i += 4) { const d = Math.max(Math.abs(a.d[i] - b2.d[i]), Math.abs(a.d[i + 1] - b2.d[i + 1]), Math.abs(a.d[i + 2] - b2.d[i + 2])); sum += d; if (d > max) max = d; if (d > 24) bad++; } return { sameSize: true, mean: +(sum / n).toFixed(3), max, badPct: +(100 * bad / n).toFixed(3) }; };
    const url = (b2) => URL.createObjectURL(b2);
    const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
    const contacts = [
      { firstName: 'Priya', lastName: 'Nair', company: 'Nair Dental', website: 'https://nairdental.example', industry: 'dental', city: 'Austin' },
      { firstName: 'Marcus', company: 'Webb & Sons Plumbing', website: 'https://webbplumbing.example' },
      { firstName: 'Zoë', lastName: 'Łukasiewicz-Fernández', company: 'Ünïcode Café & Bäckerei', website: 'https://cafe.example' },
    ];
    const templates = ['website-spotlight', 'personal-greeting', 'before-and-after'].filter((id) => P.getTemplate(id));
    const rows = []; const files = {};
    for (const [ci, contact] of contacts.entries()) for (const tpl of templates) {
      const draw = { templateId: tpl, contact, headline: '', frame, site, logo, width: 960, height: 540, durationSeconds: 27, showPlay: true };
      // Video Outreach: the existing renderThumbnail with a template look
      const settings = O.thumbSettings({ template: tpl, type: 'static' });
      const outreachJpg = await O.renderThumbnail({ frames: [frame], siteUrl: '/landing-previews/app-window.jpg', logoUrl: '/icon-512.png', text: '', settings, seconds: 27, contact });
      // The designer: the same compile, exported by the designer's exporter
      const c = P.compileOutreach(draw);
      const des = await X.exportProject(c.project, { 'outreach:frame': frame, 'outreach:site': site, 'outreach:logo': logo }, { format: 'image/png', maxBytes: null, width: 960 });
      const a = await px(outreachJpg); const d2 = await px(des.blob);
      rows.push({ contact: contact.firstName, tpl, ...diff(a, d2) });
      if (ci === 0) { files[`${tpl}-outreach.jpg`] = url(outreachJpg); files[`${tpl}-designer.png`] = des.dataUrl; }
    }
    return { rows, files: Object.keys(files), data: Object.fromEntries(await Promise.all(Object.entries(files).map(async ([k, v]) => [k, v.startsWith('data:') ? v.split(',')[1] : b64(new Uint8Array(await (await fetch(v)).arrayBuffer()))]))) };
  }, { base });
  for (const [k, v] of Object.entries(R.engine.data)) fs.writeFileSync(`${OUT}/${k}`, Buffer.from(v, 'base64'));
  delete R.engine.data;

  R.worker = await page.evaluate(async ({ base }) => {
    const P = await import(`/${base}/personalized/index.ts`); const X = await import(`/${base}/exportImage.ts`); const W = await import(`/${base}/personalized/workerRender.ts`);
    const C = await import('/src/lib/thumbnailCore/index.js'); await P.ensureTemplateFonts();
    const logo = await C.loadImage('/icon-512.png'); const site = await C.loadImage('/landing-previews/app-window.jpg');
    const px = async (blob) => { const bm = await createImageBitmap(blob); const c = C.makeCanvas(bm.width, bm.height); const x = C.get2d(c, { willReadFrequently: true }); x.drawImage(bm, 0, 0); return x.getImageData(0, 0, bm.width, bm.height).data; };
    // The sandbox proxy blocks Google Fonts, so the page has no Inter of its own. Register the SAME self-hosted Inter file on the page
    // that the worker loads, which is what a page with Inter loaded looks like to the worker gate (workerRender.pageHasInter).
    const before = await W.pageHasInter();
    const face = new FontFace('Inter', 'url(/fonts/personalization-sans-latin.woff2) format("woff2")', { weight: '100 900' }); await face.load(); document.fonts.add(face);
    const interOk = await W.pageHasInter();
    const out = { supported: W.workerRenderSupported(), pageHadInterBefore: before, pageHasInterNow: interOk, perTemplate: [] };
    const ids = P.TEMPLATES.filter((t) => !t.needs.includes('qr')).slice(0, 30).map((t) => t.id);
    const mk = (id, i) => { const d = P.thumbDataFromContact({ firstName: ['Priya', 'Marcus', 'Zoë'][i % 3], company: ['Nair Dental', 'Webb & Sons', 'Café Ünï'][i % 3], website: 'https://x.example', industry: 'dental', city: 'Austin' }, { logoUrl: 'logo', screenshotUrl: 'site' }); const sizes = { logo: { w: logo.naturalWidth, h: logo.naturalHeight }, site: { w: site.naturalWidth, h: site.naturalHeight } }; return P.compileThumbnail(P.getTemplate(id), d, { width: 1280, height: 720, measure: (await_measure), assetSizes: sizes }); };
    const { makeMeasure } = await import(`/${base}/measure.ts`); const await_measure = makeMeasure();
    const assets = { logo, site };
    let identical = 0; const differ = []; let eligible = 0;
    for (const [i, id] of ids.entries()) {
      const c = mk(id, i); const opts = { format: 'image/png', maxBytes: null, width: 640 };
      const can = W.workerCanDraw(c.project, interOk); if (can) eligible++;
      const page = await X.exportProject(c.project, assets, opts);
      const wk = await W.exportProjectPreferWorker(c.project, assets, opts);
      const a = await px(page.blob), w = await px(wk.blob); let max = 0, n = 0; for (let k = 0; k < a.length; k++) { const d = Math.abs(a[k] - w[k]); if (d > max) max = d; if (d > 0) n++; }
      out.perTemplate.push({ id, eligible: can, path: wk.path, size: `${wk.width}x${wk.height}`, maxChannelDiff: max, differingChannels: n });
      if (wk.path === 'worker') { if (max === 0) identical++; else differ.push(id); }
    }
    out.total = ids.length; out.eligibleForWorker = eligible; out.viaWorker = out.perTemplate.filter((r) => r.path === 'worker').length;
    out.workerIdenticalToPage = identical; out.workerDiffers = differ;
    // the page stays responsive while a batch renders in the worker (longest gap between animation frames)
    const gaps = async (fn) => { let last = performance.now(), max = 0, run = true; const tick = () => { const n = performance.now(); max = Math.max(max, n - last); last = n; if (run) requestAnimationFrame(tick); }; requestAnimationFrame(tick); await fn(); run = false; await new Promise((r) => setTimeout(r, 50)); return Math.round(max); };
    const elig = ids.filter((id, i) => W.workerCanDraw(mk(id, i).project, interOk)); out.batchSize = 60; out.batchIds = Array.from({ length: 60 }, (_, i) => elig[i % elig.length]);
    const batch = out.batchIds.map((id, i) => mk(id, i));
    const opts = { format: 'image/jpeg', maxBytes: 400000, width: 1280 };
    const t0 = performance.now(); out.longestFrameGapPageMs = await gaps(async () => { for (const c of batch) await X.exportProject(c.project, assets, opts); }); out.pageBatchMs = Math.round(performance.now() - t0);
    const t1 = performance.now(); out.longestFrameGapWorkerMs = await gaps(async () => { await Promise.all(batch.map((c) => W.exportProjectPreferWorker(c.project, assets, opts))); }); out.workerBatchMs = Math.round(performance.now() - t1);
    return out;
  }, { base });

  R.gif = await page.evaluate(async ({ base }) => {
    const P = await import(`/${base}/personalized/index.ts`); const O = await import('/src/lib/outreach/thumbnail.js'); const C = await import('/src/lib/thumbnailCore/index.js');
    await P.ensureTemplateFonts();
    const logo = await C.loadImage('/icon-512.png'); const site = await C.loadImage('/landing-previews/app-window.jpg');
    // REAL video frames through the shared core
    const clip = '/__engine-clip.webm';
    const frames = await C.grabFrames(clip, [0.5, 1.5, 2.5, 3.5, 4.5, 5.5], { width: 600, height: 338 });
    const sig = (f) => { const d = C.get2d(f, { willReadFrequently: true }).getImageData(0, 0, 600, 338).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0; return h; };
    const distinctFrames = new Set(frames.map(sig)).size;
    const gifInfo = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); const hdr = String.fromCharCode(...u.slice(0, 6)); const w = u[6] | (u[7] << 8), h = u[8] | (u[9] << 8); let loop = false; for (let i = 13; i < u.length - 1; i++) { if (u[i] === 0x21 && u[i + 1] === 0xff && String.fromCharCode(...u.slice(i + 3, i + 14)) === 'NETSCAPE2.0') { loop = true; break; } } const dec = new ImageDecoder({ data: u, type: 'image/gif' }); await dec.completed; await dec.tracks.ready; const frames = dec.tracks.selectedTrack.frameCount; const first = (await dec.decode({ frameIndex: 0 })).image; const second = frames > 1 ? (await dec.decode({ frameIndex: 1 })).image : null; const out = { signature: hdr, w, h, bytes: u.length, loops: loop, frames, repeatCount: dec.tracks.selectedTrack.animated ? 'animated' : 'static', firstFrameMs: +(first.duration / 1000).toFixed(0), secondFrameMs: second ? +(second.duration / 1000).toFixed(0) : null }; first.close(); second?.close(); return out; };
    const contact = { firstName: 'Priya', lastName: 'Nair', company: 'Nair Dental', website: 'https://nairdental.example' };
    const settings = O.thumbSettings({ template: 'website-spotlight', type: 'gif' });
    const set = await O.renderThumbnailSet({ frames, siteUrl: '/landing-previews/app-window.jpg', logoUrl: '/icon-512.png', text: '', settings, seconds: 6, contact });
    const outreach = { gif: await gifInfo(set.main), stillType: set.still.type, stillBytes: set.still.size };
    // the designer's exporter, same contact and look
    const draw = { templateId: 'website-spotlight', contact, headline: '', frame: frames[0], site, logo, width: 600, height: 338, durationSeconds: 6, showPlay: true };
    const comp = P.compileOutreach(draw);
    const deps = await P.browserDeps();
    const res = await P.exportGif(comp, { 'outreach:frame': frames[0], 'outreach:site': site, 'outreach:logo': logo }, deps, { backgrounds: undefined });
    const designer = { gif: await gifInfo(res.gif), stillType: res.still.type, frames: res.frames, fits: res.fits };
    // first GIF frame == the still, decoded by the browser's own GIF decoder
    const decodeFirst = async (blob) => { const dec = new ImageDecoder({ data: await blob.arrayBuffer(), type: 'image/gif' }); const { image } = await dec.decode({ frameIndex: 0 }); const c = C.makeCanvas(image.displayWidth, image.displayHeight); C.get2d(c, { willReadFrequently: true }).drawImage(image, 0, 0); const d = C.get2d(c).getImageData(0, 0, c.width, c.height).data; image.close(); return { w: c.width, h: c.height, d }; };
    const bmd = async (blob, W2 = 0, H2 = 0) => { const bm = await createImageBitmap(blob); const c = C.makeCanvas(W2 || bm.width, H2 || bm.height); const x = C.get2d(c, { willReadFrequently: true }); x.drawImage(bm, 0, 0, c.width, c.height); return { w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data }; };
    const mean = (a, b2) => { if (a.w !== b2.w || a.h !== b2.h) return `size ${a.w}x${a.h} vs ${b2.w}x${b2.h}`; let s = 0; for (let i = 0; i < a.d.length; i += 4) s += Math.max(Math.abs(a.d[i] - b2.d[i]), Math.abs(a.d[i + 1] - b2.d[i + 1]), Math.abs(a.d[i + 2] - b2.d[i + 2])); return +(s / (a.w * a.h)).toFixed(2); };
    let firstFrame = {};
    try { firstFrame = { outreachGifVsItsStill: mean(await decodeFirst(set.main), await bmd(set.still, 600, 338)), designerGifVsItsStill: mean(await decodeFirst(res.gif), await bmd(res.still, 600, 338)) }; } catch (e) { firstFrame = { error: String(e).slice(0, 120) }; }
    const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
    const urlOf = async (b2) => b64(new Uint8Array(await b2.arrayBuffer()));
    return { distinctFrames, outreach, designer, firstFrame, files: { 'outreach.gif': await urlOf(set.main), 'designer.gif': await urlOf(res.gif), 'outreach-still.jpg': await urlOf(set.still) } };
  }, { base });
  for (const [k, v] of Object.entries(R.gif.files)) fs.writeFileSync(`${OUT}/${k}`, Buffer.from(v, 'base64'));
  delete R.gif.files;

  R.noHang = await page.evaluate(async () => {
    const C = await import('/src/lib/thumbnailCore/index.js');
    const v = await C.openVideo('/__engine-clip.webm');
    const t0 = performance.now(); let ended = 'never';
    // a seek that can never finish: the video is released while the seek waits
    const p = C.seekTo(v, 3, { timeoutMs: 4000 }).then(() => 'seeked', (e) => e.name === 'AbortError' ? 'ended (released)' : `ended (${e.message})`);
    C.release(v); ended = await Promise.race([p, new Promise((r) => setTimeout(() => r('HUNG'), 6000))]);
    const timeout = await C.openVideo('/__missing-video.webm', { timeoutMs: 3000 }).then(() => 'opened', (e) => e.message);
    return { afterRelease: ended, ms: Math.round(performance.now() - t0), missingVideo: timeout };
  });
} finally { fs.rmSync(CLIP, { force: true }); }
R.pageErrors = errors;
fs.writeFileSync(`${OUT}/engine-results.json`, JSON.stringify(R, null, 2));
console.log(JSON.stringify({ engine: R.engine.rows, worker: { ...R.worker, perTemplate: `(${R.worker.perTemplate.length} rows)` }, gif: R.gif, noHang: R.noHang, pageErrors: errors.length }, null, 1));
await b.close();
