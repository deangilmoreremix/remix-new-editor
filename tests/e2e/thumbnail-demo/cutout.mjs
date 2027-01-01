/* global process, console, window, document */
// Presenter background removal in a REAL browser with the app's own free tool (MediaPipe, runs on the device).
//   node tests/e2e/thumbnail-demo/cutout.mjs --out /some/dir [--url http://localhost:3100]
// Cuts the background out of a real portrait, checks the result is a PNG with real transparency around the edges and an opaque
// subject in the middle, places it on a coloured background and on a website picture, and lists every network request made.
// Passes only if the page made NO request outside this site except web fonts (MediaPipe's own usage-log call is blocked by the app).
import fs from 'node:fs'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './cutout-out'); const URL_ = arg('url', 'http://localhost:3100'); fs.mkdirSync(OUT, { recursive: true });
const origin = new URL(URL_).origin;
const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const remote = []; const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//; // page-wide web fonts, not the cut-out
const outside = []; page.on('request', (r) => { const u = r.url(); let same = false; try { same = new URL(u).origin === origin; } catch { /* not a URL */ } if (same || /^(data|blob):/.test(u) || FONTS.test(u)) return; outside.push({ url: u, method: r.method(), bodyBytes: Buffer.byteLength(r.postData() || '') }); remote.push(u); });
// Every request the page makes, same-origin included: a same-origin call to a function or API route could still be the paid path.
const all = []; page.on('request', (r) => { all.push({ url: r.url(), method: r.method(), body: (r.postData() || '').slice(0, 200) }); });
const PAID = /\/functions\/|\/\.netlify\/|\/api\/|\/rest\/v1|\/storage\/|muapi|openai|anthropic|replicate|fal\.(ai|run)|elevenlabs|stability|beam\.cloud|supabase|segmind|removebg|remove\.bg|clipdrop/i;
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
let mark = 0; const base = 'src/features/personalization/components/social-publishing/thumbnail/designer';
mark = all.length;
// MediaPipe's browser runtime needs WebGL. Without it (headless Firefox here) nothing can be cut out: check that the failure is plain, quick and leaves the page working, then stop; this is NOT a pass of the cut-out itself.
if (await page.evaluate(() => { try { return !document.createElement('canvas').getContext('webgl2'); } catch { return true; } })) {
  const t0 = Date.now();
  const msg = await page.evaluate(async ({ base }) => { const A = await import(`/${base}/designerAssets.ts`); const T = await import(`/${base}/pictureTools.ts`); const im = await A.loadImage('/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg'); try { await T.runFreeTool('cutout_person', im); return null; } catch (e) { return e.message; } }, { base });
  await b.close();
  const clean = typeof msg === 'string' && /needs WebGL/.test(msg) && !/emscripten|kGpuService/i.test(msg) && outside.length === 0;
  console.log(`${clean ? 'SKIP' : 'FAIL'}: no WebGL in ${BROWSER} here, so the background removal could not run. The app said (${Date.now() - t0} ms): ${msg}`); process.exit(clean ? 0 : 1);
}
const r = await page.evaluate(async ({ base }) => {
  const A = await import(`/${base}/designerAssets.ts`); const T = await import(`/${base}/pictureTools.ts`);
  const src = '/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg';
  const im = await A.loadImage(src); const t0 = performance.now();
  const dataUrl = await T.runFreeTool('cutout_person', im); const ms = Math.round(performance.now() - t0);
  const cut = await A.loadImage(dataUrl); const w = cut.naturalWidth || cut.width, h = cut.naturalHeight || cut.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(cut, 0, 0);
  const alphaAt = (px, py) => x.getImageData(Math.floor(px * w), Math.floor(py * h), 1, 1).data[3];
  // Top corners and both sides must be clear. The bottom corners are only reported: a head-and-shoulders portrait legitimately reaches the bottom edge.
  const corners = [alphaAt(0.02, 0.02), alphaAt(0.98, 0.02)]; const sides = [alphaAt(0.02, 0.5), alphaAt(0.98, 0.5)]; const bottom = [alphaAt(0.02, 0.98), alphaAt(0.98, 0.98)];
  const centre = alphaAt(0.5, 0.6);
  const all = x.getImageData(0, 0, w, h).data; let clear = 0, solid = 0; for (let i = 3; i < all.length; i += 4) { if (all[i] < 20) clear++; else if (all[i] > 235) solid++; }
  // composite on a colour and on a website picture (what the designer does for presenter-over-screenshot)
  const shot = await A.loadImage('/landing-previews/app-window.jpg');
  const out = document.createElement('canvas'); out.width = 960; out.height = 540; const o = out.getContext('2d');
  o.drawImage(shot, 0, 0, 960, 540); const hh = 520, ww = Math.round(hh * w / h); o.drawImage(cut, 960 - ww - 20, 540 - hh, ww, hh);
  const col = document.createElement('canvas'); col.width = 480; col.height = 270; const cc = col.getContext('2d'); cc.fillStyle = '#0e7490'; cc.fillRect(0, 0, 480, 270); const h2 = 260, w2 = Math.round(h2 * w / h); cc.drawImage(cut, 240 - w2 / 2, 270 - h2, w2, h2);
  return { ms, w, h, corners, centre, sides, bottom, clearShare: clear / (all.length / 4), solidShare: solid / (all.length / 4), cutPng: dataUrl, onShot: out.toDataURL('image/png'), onColour: col.toDataURL('image/png') };
}, { base });
const save = (n, d) => fs.writeFileSync(`${OUT}/${n}`, Buffer.from(d.split(',')[1], 'base64'));
save('cutout.png', r.cutPng); save('on-website.png', r.onShot); save('on-colour.png', r.onColour);
const rep = { ms: r.ms, size: `${r.w}x${r.h}`, topCornerAlpha: r.corners, sideAlpha: r.sides, bottomCornerAlpha: r.bottom, centreAlpha: r.centre, clearShare: +r.clearShare.toFixed(3), solidShare: +r.solidShare.toFixed(3), nonLocalRequests: outside, pageErrors: errors };
fs.writeFileSync(`${OUT}/cutout.json`, JSON.stringify(rep, null, 1)); console.log(JSON.stringify(rep, null, 1));
await b.close();
const during = all.slice(mark).filter((q) => !/^(data|blob):/.test(q.url));
const paidAtLoad = all.slice(0, mark).filter((q) => PAID.test(q.url) && q.method !== 'GET');
const paidHits = during.filter((q) => PAID.test(q.url) && !/^(data|blob):/.test(q.url)).filter((q) => !/\.(js|ts|tsx|jsx|css|map|json|woff2?|png|jpe?g|svg)(\?|$)/.test(q.url));
const nonGet = during.filter((q) => q.method !== 'GET');
if (paidAtLoad.length) console.log(`note: the page itself made ${paidAtLoad.length} call(s) to a paid-looking route while LOADING, before the cut-out started: ` + paidAtLoad.map((q) => `${q.method} ${q.url} ${q.body}`).join(' | '));
console.log(`requests while cutting out: ${during.length} (${nonGet.length} non-GET, ${paidHits.length} to paid-looking endpoints)`);
for (const q of during) console.log(`  ${q.method} ${q.url.slice(0, 140)}`);
fs.writeFileSync(`${OUT}/cutout-requests.json`, JSON.stringify({ during, paidHits, nonGet, paidAtLoad }, null, 1));
const ok = paidHits.length === 0 && nonGet.length === 0 && r.corners.every((a) => a < 40) && r.sides.every((a) => a < 40) && r.centre > 200 && r.clearShare > 0.1 && r.solidShare > 0.1 && outside.length === 0 && errors.length === 0;
console.log(ok ? 'PASS: background removed locally' : 'FAIL'); process.exit(ok ? 0 : 1);
