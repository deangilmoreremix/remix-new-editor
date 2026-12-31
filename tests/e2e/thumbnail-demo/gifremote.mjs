/* global process, console, window, document, localStorage, ImageDecoder, createImageBitmap, OffscreenCanvas, atob, fetch, Buffer, btoa*/
// GIF and stills through the REAL designer UI with a REMOTE picture (a site that sends NO CORS headers), plus presenter / play-button movement.
//   Real: the designer (mounted with its own `personalization` prop through tests/e2e/thumbnail-demo/harness/mountDesigner.jsx), the template list,
//         the Export panel's "Create GIF", the PNG / JPEG / WebP "Use this thumbnail", the GIF and still download buttons, the shared picture loader
//         (src/lib/thumbnailCore/images.js), the GIF encoder worker, ImageDecoder decoding the result.
//   STAND-IN: the picture host is a second local origin (127.0.0.1:4100) with no CORS headers, and the ONLY thing stubbed in Playwright is the
//         same-origin `POST /api/personalization/download-image` route. The stub stands in for the real server route: it fetches the picture
//         from the remote origin and answers { results: [{ ok, dataUrl }] } as the real route does. The real route was NOT exercised.
//   node tests/e2e/thumbnail-demo/gifremote.mjs --out /some/dir      (dev server on :3100; PLAYWRIGHT_MODULE points at playwright)
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './gifremote-out'); const URL_ = arg('url', 'http://localhost:3100'); const PUB = path.resolve('public'); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + detail : ''}`); };
const PICS = { logo: 'icon-512.png', shot: 'landing-previews/app-window.jpg', pres: 'academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg' };
const MIME = { png: 'image/png', jpg: 'image/jpeg' };

// The remote origin: serves the real pictures and sends NO Access-Control-* header (and no CORP either).
const hits = []; const srv = http.createServer((req, res) => {
  const f = path.join(PUB, decodeURIComponent(req.url.split('?')[0]));
  hits.push(req.url);
  if (!f.startsWith(PUB) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[f.split('.').pop()] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
await new Promise((r) => srv.listen(4100, '127.0.0.1', r)); const REMOTE = 'http://127.0.0.1:4100';

const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
let proxyCalls = [];
async function session(name, personalization) {
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true }); const page = await ctx.newPage();
  await ctx.addInitScript(() => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  // Stand-in for POST /api/personalization/download-image (the signed-in server route). Public route answers 401 so it is never needed.
  await page.route('**/api/personalization/download-image', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}'); const out = [];
    for (const u of body.urls || []) {
      proxyCalls.push(u);
      try { const r = await fetch(u); const buf = Buffer.from(await r.arrayBuffer()); out.push({ ok: true, url: u, dataUrl: `data:${r.headers.get('content-type')};base64,${buf.toString('base64')}` }); } catch { out.push({ ok: false, url: u }); }
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: out }) });
  });
  await page.route('**/api/demo/download-image', (route) => route.fulfill({ status: 401, body: '{}' }));
  await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
  // The dev server may re-optimise dependencies on the first import and reload the page once: retry the mount until it sticks.
  for (let attempt = 0; attempt < 4; attempt++) {
    try { await page.evaluate(async (p) => {
    const el = document.createElement('div'); el.id = 'gr-host'; el.style.cssText = 'position:fixed;inset:0;z-index:99999;overflow:auto;background:#0b0b10;padding:16px'; document.body.appendChild(el);
    const m = await import('/tests/e2e/thumbnail-demo/harness/mountDesigner.jsx'); m.mountDesigner(el, { personalization: p });
    }, personalization); break; } catch (e) { if (!/context was destroyed|navigation/i.test(e.message) || attempt === 3) throw e; await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 }); }
  }
  await page.waitForSelector('[data-testid=thumbnail-designer]', { timeout: 60000 });
  return { page, ctx, errors, name };
}
// Decode a GIF in the browser with ImageDecoder; returns per-frame RGBA summaries computed in the page.
async function analyse(page, gifB64, boxes) {
  return page.evaluate(async ({ gifB64, boxes }) => {
    const bytes = Uint8Array.from(atob(gifB64), (c) => c.charCodeAt(0));
    const dec = new ImageDecoder({ data: bytes, type: 'image/gif' }); await dec.completed; await dec.tracks.ready;
    const track = dec.tracks.selectedTrack; const n = track.frameCount; const frames = [];
    for (let i = 0; i < n; i++) { const { image } = await dec.decode({ frameIndex: i }); const bm = await createImageBitmap(image); const c = new OffscreenCanvas(bm.width, bm.height); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0); frames.push(x.getImageData(0, 0, bm.width, bm.height)); image.close(); }
    const W = frames[0].width, H = frames[0].height;
    const boxDiff = (a, bb, box) => { let s = 0, cnt = 0; for (let y = Math.max(0, Math.floor(box.y)); y < Math.min(H, Math.ceil(box.y + box.h)); y++) for (let xx = Math.max(0, Math.floor(box.x)); xx < Math.min(W, Math.ceil(box.x + box.w)); xx++) { const i = (y * W + xx) * 4; s += Math.abs(a.data[i] - bb.data[i]) + Math.abs(a.data[i + 1] - bb.data[i + 1]) + Math.abs(a.data[i + 2] - bb.data[i + 2]); cnt++; } return cnt ? s / cnt / 3 : 0; };
    const out = { frames: n, W, H, repetitionCount: track.repetitionCount, animated: track.animated, boxes: {} };
    for (const [k, box] of Object.entries(boxes || {})) { let max = 0, maxAt = 0; for (let i = 1; i < n; i++) { const d = boxDiff(frames[0], frames[i], box); if (d > max) { max = d; maxAt = i; } } out.boxes[k] = { maxDiffFromFrame0: +max.toFixed(2), atFrame: maxAt, lastVsFirst: +boxDiff(frames[0], frames[n - 1], box).toFixed(2) }; }
    const f0 = frames[0].data; let bin = ''; for (let i = 0; i < f0.length; i += 8192) bin += String.fromCharCode.apply(null, f0.subarray(i, i + 8192)); out.frame0 = btoa(bin);
    return out;
  }, { gifB64, boxes });
}
async function drive(S, { template = 'animated-presenter' } = {}) {
  const { page } = S;
  await page.getByTestId(`ptemplate-${template}`).first().click(); await page.waitForSelector('[data-testid=personalize-applied]', { timeout: 60000 });
  await page.waitForTimeout(1500);
  const exp = page.getByTestId('export-panel'); await exp.getByRole('button', { name: /Animated GIF and email-ready picture/ }).click();
  await exp.getByRole('button', { name: /^Email preset/ }).click();
  await exp.getByRole('button', { name: 'Create GIF' }).click(); await page.waitForSelector('[data-testid=gif-result]', { timeout: 120000 });
  const info = await page.getByTestId('gif-result').innerText();
  const [dl1] = await Promise.all([page.waitForEvent('download'), page.getByTestId('gif-result').getByRole('button', { name: /^GIF$/ }).click()]); const gifPath = `${OUT}/${S.name}.gif`; await dl1.saveAs(gifPath);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByTestId('gif-result').getByRole('button', { name: /Still JPEG/ }).click()]); const stillPath = `${OUT}/${S.name}-still.jpg`; await dl2.saveAs(stillPath);
  const stills = {};
  for (const [fmt, ext] of [['PNG', 'png'], ['JPEG', 'jpg'], ['WebP', 'webp']]) {
    await page.getByTestId('designer-export').getByRole('radio', { name: fmt, exact: true }).click();
    await page.evaluate(() => { window.__done = null; });
    await page.getByTestId('designer-export').getByRole('button', { name: /Use this thumbnail/ }).click(); await page.waitForFunction(() => window.__done, null, { timeout: 60000 });
    const d = await page.evaluate(() => ({ type: window.__done.type, width: window.__done.width, height: window.__done.height, dataUrl: window.__done.dataUrl, project: { w: window.__done.project.width, h: window.__done.project.height, layers: window.__done.project.layers.map((l) => ({ name: l.name, role: l.role, kind: l.kind, x: l.x, y: l.y, w: l.w, h: l.h, src: l.src && String(l.src).slice(0, 60) })) } }));
    const buf = Buffer.from(d.dataUrl.split(',')[1], 'base64'); fs.writeFileSync(`${OUT}/${S.name}.${ext}`, buf); stills[fmt] = { type: d.type, width: d.width, height: d.height, bytes: buf.length, path: `${OUT}/${S.name}.${ext}`, project: d.project };
  }
  return { info, gifPath, stillPath, stills };
}
const gifMeta = (buf) => { const sig = buf.subarray(0, 6).toString('latin1'); const w = buf.readUInt16LE(6), h = buf.readUInt16LE(8); const loops = buf.includes(Buffer.from('NETSCAPE2.0')); const li = buf.indexOf(Buffer.from('NETSCAPE2.0')); const loopCount = li >= 0 ? buf.readUInt16LE(li + 13) : null; return { sig, w, h, loops, loopCount }; };
const meanDiff = (a, c) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - c[i]) + Math.abs(a[i + 1] - c[i + 1]) + Math.abs(a[i + 2] - c[i + 2]); return s / (a.length / 4) / 3; };
const b64buf = (s) => Buffer.from(s, 'base64');
try {
  const remoteP = { firstName: 'Priya', businessName: 'Nair Dental', website: 'https://nairdental.example', industry: 'dental', cta: 'Watch your video', brandColor: '#0e7490', logoUrl: `${REMOTE}/${PICS.logo}`, screenshotUrl: `${REMOTE}/${PICS.shot}`, presenterUrl: `${REMOTE}/${PICS.pres}` };
  const localP = { ...remoteP, logoUrl: `/${PICS.logo}`, screenshotUrl: `/${PICS.shot}`, presenterUrl: `/${PICS.pres}` };
  const noneP = { ...remoteP, logoUrl: '', screenshotUrl: '', presenterUrl: '' };
  const runs = {};
  for (const [name, p] of [['remote', remoteP], ['local', localP], ['none', noneP]]) {
    const S = await session(name, p); const r = await drive(S);
    // geometry of the presenter and play button, from the exported design (scaled to the 600 px GIF)
    const proj = r.stills.PNG.project; const k = 600 / proj.w; const pres = proj.layers.find((l) => l.role === 'subject'); const play = proj.layers.filter((l) => l.name === 'Play button' || l.name === 'Play icon');
    const sc = (l, pad = 0) => ({ x: l.x * k - pad, y: l.y * k - pad, w: l.w * k + 2 * pad, h: l.h * k + 2 * pad });
    const boxes = {}; if (pres) boxes.presenter = sc(pres, 12); if (play[0]) boxes.play = sc(play[0], 12); boxes.cornerStatic = { x: 0, y: 0, w: 30, h: 30 };
    const gifBuf = fs.readFileSync(r.gifPath); const meta = gifMeta(gifBuf);
    r.an = await analyse(S.page, gifBuf.toString('base64'), boxes); r.meta = meta; r.gifBytes = gifBuf.length; r.boxes = boxes; r.errors = S.errors; r.hasPresenterLayer = !!pres; r.hasPlay = play.length; runs[name] = r;
    await S.page.screenshot({ path: `${OUT}/${name}-designer.png` }); await S.ctx.close();
  }
  const R = runs.remote, L = runs.local, N = runs.none;
  // ---- 1. the GIF through the real UI with remote pictures
  ok('GIF signature is GIF89a/GIF87a', /^GIF8[79]a$/.test(R.meta.sig), R.meta.sig);
  ok('GIF is 600x338', R.meta.w === 600 && R.meta.h === 338 && R.an.W === 600 && R.an.H === 338, `${R.meta.w}x${R.meta.h}`);
  ok('GIF has 24 frames', R.an.frames === 24, R.an.frames);
  ok('GIF loops forever (NETSCAPE2.0, loop count 0; ImageDecoder repetitionCount Infinity, or -1 in WebKit, which reads the same loop-forever bytes that way)', R.meta.loops && R.meta.loopCount === 0 && (R.an.repetitionCount === Infinity || (BROWSER === 'webkit' && R.an.repetitionCount === -1)), `loopCount=${R.meta.loopCount} rep=${R.an.repetitionCount}`);
  ok('GIF is within the 2 MB limit and the panel says it fits', R.gifBytes <= 2 * 1048576 && /Fits the/.test(R.info), `${R.gifBytes} bytes; ${R.info.replace(/\s+/g, ' ').slice(0, 120)}`);
  ok('GIF download button saved a file; still JPEG download saved a file', fs.statSync(R.gifPath).size > 1000 && fs.statSync(R.stillPath).size > 1000, `${fs.statSync(R.stillPath).size} bytes still`);
  const still = fs.readFileSync(R.stillPath); ok('Still fallback is a JPEG', still[0] === 0xff && still[1] === 0xd8);
  // remote pixels present: frame 0 of the remote run matches the run with the same pictures from the same origin, and differs from the run with none
  const dRL = meanDiff(b64buf(R.an.frame0), b64buf(L.an.frame0)); const dRN = meanDiff(b64buf(R.an.frame0), b64buf(N.an.frame0));
  ok('Remote pictures are in GIF frame 0 (matches the same-origin render, differs from the picture-less render)', dRL < 3 && dRN > 8 && dRN > dRL * 4, `mean abs diff remote-vs-local=${dRL.toFixed(2)}, remote-vs-none=${dRN.toFixed(2)}`);
  ok('The stand-in download route was used for the remote pictures (and the remote origin never got CORS)', new Set(proxyCalls.filter((u) => u.startsWith(REMOTE))).size >= 3, `${new Set(proxyCalls).size} distinct urls proxied`);
  for (const fmt of ['PNG', 'JPEG', 'WebP']) {
    const s = R.stills[fmt]; const buf = fs.readFileSync(s.path); const magic = fmt === 'PNG' ? buf.subarray(1, 4).toString() === 'PNG' : fmt === 'JPEG' ? buf[0] === 0xff && buf[1] === 0xd8 : buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
    ok(`${fmt} still exports with remote pictures (${s.type}, ${s.width}x${s.height}, ${s.bytes} bytes)`, magic && s.width === 1280 && s.height === 720 && s.bytes > 5000 && s.bytes <= 2 * 1048576);
  }
  const pngR = R.stills.PNG, pngN = N.stills.PNG; ok('PNG with remote pictures differs from the picture-less PNG (size differs)', pngR.bytes !== pngN.bytes, `${pngR.bytes} vs ${pngN.bytes}`);
  // ---- 4. movement
  ok('Template has a presenter layer and a play button', R.hasPresenterLayer && R.hasPlay > 0, `play layers=${R.hasPlay}`);
  const bp = R.an.boxes.presenter, bl = R.an.boxes.play, bc = R.an.boxes.cornerStatic;
  ok('Presenter moves: pixel difference inside the presenter box between frames', bp && bp.maxDiffFromFrame0 > 3, JSON.stringify(bp));
  ok('Presenter returns to start (last frame close to frame 0: loop is seamless)', bp && bp.lastVsFirst < bp.maxDiffFromFrame0 / 2, JSON.stringify(bp));
  ok('Play button pulses: pixel difference around the play button between frames', bl && bl.maxDiffFromFrame0 > 1, JSON.stringify(bl));
  ok('A static corner does not move (control)', bc && bc.maxDiffFromFrame0 < 1.5, JSON.stringify(bc));
  const Ln = L.an.boxes; ok('Same movement with same-origin pictures (control)', Ln.presenter.maxDiffFromFrame0 > 3, JSON.stringify(Ln.presenter));
  // ---- 5. the linked-thumbnail email HTML for the GIF, with the still JPEG as the fallback
  {
    const ctx = await b.newContext({ viewport: { width: 760, height: 700 } }); const page = await ctx.newPage();
    await ctx.route('https://thumbs.test/t.gif', (rt) => rt.fulfill({ contentType: 'image/gif', body: fs.readFileSync(R.gifPath) }));
    await ctx.route('https://thumbs.test/t-still.jpg', (rt) => rt.fulfill({ contentType: 'image/jpeg', body: fs.readFileSync(R.stillPath) }));
    await ctx.route('https://go.smartvid.test/v/tok', (rt) => rt.fulfill({ contentType: 'text/html', body: '<h1 id="landing">landing:tok</h1>' }));
    await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
    const base = 'src/features/personalization/components/social-publishing/thumbnail/designer';
    let snip; for (let a = 0; a < 4 && !snip; a++) { try { snip = await page.evaluate(async (bs) => { const P = await import(`/${bs}/personalized/index.ts`); return P.buildEmailSnippet({ videoUrl: 'https://go.smartvid.test/v/tok', thumbnailUrl: 'https://thumbs.test/t.gif', fallbackUrl: 'https://thumbs.test/t-still.jpg', alt: P.thumbnailAlt('Priya', 'Nair Dental'), width: 600 }); }, base); } catch (e) { if (!/context was destroyed|navigation/i.test(e.message)) throw e; await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 }); } }
    ok('email snippet builds for the GIF address and keeps the still JPEG as the fallback address', !!snip && /t\.gif/.test(snip.html) && snip.text.includes('https://go.smartvid.test/v/tok'), snip && snip.html.slice(0, 160));
    await page.setContent(`<body style="margin:20px">${snip.html}</body>`);
    await page.waitForFunction(() => { const im = document.querySelector('a img'); return im && im.complete && im.naturalWidth > 0; }, null, { timeout: 8000 });
    const w = await page.evaluate(() => document.querySelector('a img').naturalWidth);
    const [tab] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }), page.click('a img')]); await tab.waitForSelector('#landing');
    ok('the email GIF loads at 600 px and a click opens the contact\'s own landing page', w === 600 && /landing:tok/.test(await tab.textContent('#landing')), `naturalWidth=${w}`);
    fs.writeFileSync(`${OUT}/email-gif.html`, snip.html); await ctx.close();
  }
  ok('No page errors', [R, L, N].every((r) => r.errors.length === 0), [R, L, N].flatMap((r) => r.errors).slice(0, 3).join(' | '));
  fs.writeFileSync(`${OUT}/gifremote-report.json`, JSON.stringify({ results, runs: Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, { gifBytes: v.gifBytes, meta: v.meta, an: { ...v.an, frame0: undefined }, stills: Object.fromEntries(Object.entries(v.stills).map(([f, s]) => [f, { ...s, project: undefined }])), boxes: v.boxes }])), proxied: [...new Set(proxyCalls)], remoteHits: hits.length }, null, 1));
} catch (e) { ok('suite ran without throwing', false, e.stack || e.message); }
await b.close(); srv.close();
const failed = results.filter((r) => !r.pass); console.log(`\n${results.length - failed.length}/${results.length} passed`); process.exit(failed.length ? 1 : 0);
