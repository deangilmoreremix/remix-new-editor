/* global process, console, window, document */
// The PRODUCTION render worker, in a real browser: draws a design on the page (dev server) and in the worker bundle the build emits
// (vite preview of a `vite build`), then compares the two PNGs. Usage:
//   npx vite build --outDir /tmp/dist-build && npx vite preview --outDir /tmp/dist-build --port 3200 &   (and the dev server on :3100)
//   node tests/e2e/thumbnail-demo/engine-prod.mjs --dist /tmp/dist-build --out /tmp/out
import fs from 'node:fs'; import { createRequire } from 'node:module';
// BROWSER=chromium (default) | firefox | webkit.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const DIST = arg('dist'); const OUT = arg('out', './engine-prod-out'); fs.mkdirSync(OUT, { recursive: true });
const workerFile = fs.readdirSync(`${DIST}/assets`).find((f) => /^renderWorker-.*\.js$/.test(f));
if (!workerFile) throw new Error('the build emitted no renderWorker chunk');
const base = 'src/features/personalization/components/social-publishing/thumbnail/designer';
const b = await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {});
const dev = await (await b.newContext()).newPage();
await dev.goto('http://localhost:3100/?dev#/thumbnail-demo', { waitUntil: 'domcontentloaded' }); await dev.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
const ids = ['personal-greeting', 'website-spotlight', 'before-after', 'restaurant', 'agency-pitch'];
const made = await dev.evaluate(async ({ base, ids }) => {
  const P = await import(`/${base}/personalized/index.ts`); const X = await import(`/${base}/exportImage.ts`); const C = await import('/src/lib/thumbnailCore/index.js'); const { makeMeasure } = await import(`/${base}/measure.ts`);
  await P.ensureTemplateFonts(); const face = new FontFace('Inter', 'url(/fonts/personalization-sans-latin.woff2) format("woff2")', { weight: '100 900' }); await face.load(); document.fonts.add(face);
  const logo = await C.loadImage('/icon-512.png'); const site = await C.loadImage('/landing-previews/app-window.jpg');
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
  const out = [];
  for (const id of ids) {
    const d = P.thumbDataFromContact({ firstName: 'Priya', company: 'Nair Dental', website: 'https://x.example' }, { logoUrl: 'logo', screenshotUrl: 'site' });
    const c = P.compileThumbnail(P.getTemplate(id), d, { width: 1280, height: 720, measure: makeMeasure(), assetSizes: { logo: { w: logo.naturalWidth, h: logo.naturalHeight }, site: { w: site.naturalWidth, h: site.naturalHeight } } });
    const r = await X.exportProject(c.project, { logo, site }, { format: 'image/png', maxBytes: null, width: 1280 });
    out.push({ id, project: JSON.parse(JSON.stringify(c.project)), png: b64(new Uint8Array(await r.blob.arrayBuffer())) });
  }
  return out;
}, { base, ids });
for (const m of made) fs.writeFileSync(`${OUT}/page-${m.id}.png`, Buffer.from(m.png, 'base64'));
const prod = await (await b.newContext()).newPage(); const errs = []; prod.on('pageerror', (e) => errs.push(e.message));
await prod.goto('http://localhost:3200/', { waitUntil: 'domcontentloaded' });
const res = await prod.evaluate(async ({ made, workerFile }) => {
  const w = new Worker(`/assets/${workerFile}`, { type: 'module' });
  const call = (id, project, assets) => new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('worker timeout')), 30000); w.onmessage = ({ data }) => { clearTimeout(t); data.ok ? resolve(data.out) : reject(new Error(data.message)); }; w.onerror = (e) => { clearTimeout(t); reject(new Error('worker error: ' + e.message)); }; w.postMessage({ id, project, assets, opts: { format: 'image/png', maxBytes: null, width: 1280 } }, Object.values(assets)); });
  const bmp = async (u) => createImageBitmap(await (await fetch(u)).blob());
  const px = async (blob) => { const bm = await createImageBitmap(blob); const c = new OffscreenCanvas(bm.width, bm.height); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0); return x.getImageData(0, 0, bm.width, bm.height).data; };
  const un = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: 'image/png' }); };
  const rows = []; const files = {};
  for (const [i, m] of made.entries()) {
    const out = await call(i + 1, m.project, { logo: await bmp('/icon-512.png'), site: await bmp('/landing-previews/app-window.jpg') });
    const a = await px(un(m.png)), c = await px(out.blob); let sum = 0, n = 0, max = 0; for (let k = 0; k < a.length; k += 4) { const d = Math.max(Math.abs(a[k] - c[k]), Math.abs(a[k + 1] - c[k + 1]), Math.abs(a[k + 2] - c[k + 2])); sum += d; if (d > 0) n++; if (d > max) max = d; }
    rows.push({ id: m.id, size: `${out.width}x${out.height}`, bytes: out.blob.size, meanAbsDiff: +(sum / (a.length / 4)).toFixed(3), pixelsDiffering: n, of: a.length / 4, maxChannelDiff: max });
    const u = new Uint8Array(await out.blob.arrayBuffer()); let s = ''; for (let q = 0; q < u.length; q += 8192) s += String.fromCharCode.apply(null, u.subarray(q, q + 8192)); files[m.id] = btoa(s);
  }
  w.terminate(); return { rows, files };
}, { made, workerFile });
for (const [id, v] of Object.entries(res.files)) fs.writeFileSync(`${OUT}/worker-${id}.png`, Buffer.from(v, 'base64'));
console.log(JSON.stringify({ workerFile, rows: res.rows, pageErrors: errs.length }, null, 1));
await b.close();
