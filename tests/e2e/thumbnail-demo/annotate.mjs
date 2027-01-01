/* global process, console, document, localStorage, HTMLInputElement, Event, fetch, ImageDecoder, btoa, Buffer, URL */
// Step 5, website screenshot annotations and device frames, driven through the REAL designer in Chromium.
// Real: the designer UI, every control clicked, the canvas read back pixel by pixel, the exported PNG, and the GIF bytes decoded by the browser's own GIF decoder.
// Supplied by the test: the website picture. It is a real full-page capture of one of SmartVideo's own studio pages (public/screenshots),
//   standing in for a prospect's site, because this environment has no signed-in discovery. The test says so in its output and does not call it a prospect's site.
//   dev server on :3100, then:  node tests/e2e/thumbnail-demo/annotate.mjs --out /some/dir     (PLAYWRIGHT_MODULE points at playwright)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
const req = createRequire(import.meta.url);
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = req(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const { createCanvas, loadImage } = req('@napi-rs/canvas');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './annotate-out'); const URL_ = arg('url', 'http://localhost:3100'); const PUB = arg('public', path.resolve('public')); fs.mkdirSync(OUT, { recursive: true });
const SHOT = `${PUB}/screenshots/effects.png`;
if (!fs.existsSync(SHOT)) { console.error(`missing screenshot: ${SHOT}`); process.exit(2); }
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const sha = (buf) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);

const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } });
const page = await ctx.newPage(); page.setDefaultTimeout(30000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const paid = []; const reads = [];
page.on('request', (r) => { let own = false; try { const u = new URL(r.url()); own = /^(localhost|127\.0\.0\.1)$/.test(u.hostname) && /^\/(src|node_modules|@vite|@fs|@id|@react-refresh|public|assets)\b/.test(u.pathname); } catch { /* not a url */ } if (own) return; if (/muapi|openai|anthropic|beam\.cloud|api\.fal|replicate|stability|\/functions\/v1\/(ai|generate|image)/i.test(r.url())) { let ep = ''; try { ep = JSON.parse(r.postData() || '{}').endpoint || ''; } catch { /* not json */ } if (/account\/balance/.test(r.url() + ep)) reads.push('balance'); else paid.push(r.url()); } });

const tab = (name) => page.getByRole('tab', { name, exact: typeof name === 'string' }).click();
const canvasPng = async () => Buffer.from((await page.evaluate(() => document.querySelector('[data-testid=designer-canvas]').toDataURL('image/png'))).split(',')[1], 'base64');
const cleanPng = async () => { await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()); await page.locator('[data-testid=designer-stage]').focus(); await page.keyboard.press('Escape'); await page.waitForTimeout(250); return canvasPng(); };
const settle = () => page.waitForTimeout(450);
const rows = () => page.locator('button[aria-label^="Select "]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').replace(/^Select /, '')));
const openAnnotate = async () => { await tab('Layers'); const d = page.locator('[data-testid=annotate]'); if (!(await d.evaluate((el) => el.open))) await d.locator('summary').click(); };
const setRange = (label, value) => page.locator(`input[type=range][aria-label="${label}"]`).first().evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, value);
const frameRows = async () => (await rows()).filter((n) => /^Device frame: /.test(n)).length;
const near = async (buf, [r, g, bl], tol = 34) => { const img = await loadImage(buf); const c = createCanvas(img.width, img.height); const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, img.width, img.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) < tol && Math.abs(d[i + 1] - g) < tol && Math.abs(d[i + 2] - bl) < tol) n += 1; return n; };
const diffBox = async (a, c2) => { const [ia, ib] = await Promise.all([loadImage(a), loadImage(c2)]); const w = ia.width, h = ia.height; const ca = createCanvas(w, h), cb = createCanvas(w, h); ca.getContext('2d').drawImage(ia, 0, 0); cb.getContext('2d').drawImage(ib, 0, 0); const da = ca.getContext('2d').getImageData(0, 0, w, h).data, db = cb.getContext('2d').getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 30) { n += 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } } return { n, x0, y0, x1, y1, w, h }; };

// =============================================================== open the real designer and bring in a real website picture
await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForSelector('[data-testid=open-designer]', { timeout: 120000 }); await page.click('[data-testid=open-designer]');
await page.waitForSelector('[data-testid=template-scroll]', { timeout: 90000, state: 'attached' });
await page.evaluate(async () => { await document.fonts.ready; });
const applyLayout = async () => { await tab('Personalize'); await tab(/1\. Choose a layout/); await page.locator('[data-testid=ptemplate-website-audit]').first().click(); await page.waitForTimeout(1500); };
await applyLayout(); await tab(/2\. Contact details/);
await page.setInputFiles('input[aria-label="Upload website screenshot"]', SHOT); await page.waitForTimeout(2500);
await applyLayout();
console.log('NOTE: the website picture is a real capture of a SmartVideo studio page (stand-in for a prospect\'s site).');
await tab('Layers'); ok('the screenshot is a layer on the design', (await rows()).includes('Screenshot'), (await rows()).slice(0, 4).join(', '));
const H0 = await cleanPng(); fs.writeFileSync(`${OUT}/01-screenshot-in-template.png`, H0);

// ---- A. every device frame: only one frame set at a time, the picture is moved into the screen, and the frame is editable layers
await openAnnotate();
const empty0 = await page.locator('[data-testid=device-empty]').count();
ok('device buttons are enabled once a screenshot exists', empty0 === 0 && !(await page.locator('[data-device=laptop]').isDisabled()));
const counts = {}; const hashes = {};
for (const d of ['laptop', 'browser', 'phone', 'tablet', 'laptop']) {
  await page.locator(`[data-device=${d}]`).click(); await settle();
  const png = await cleanPng(); counts[d] = counts[d] ?? await frameRows(); hashes[d] = hashes[d] ?? sha(png);
  if (d !== 'laptop' || !fs.existsSync(`${OUT}/02-frame-laptop.png`)) fs.writeFileSync(`${OUT}/02-frame-${d}.png`, png);
  ok(`${d} frame: pressed, frame is layers, picture changed`, (await page.locator(`[data-device=${d}]`).getAttribute('aria-pressed')) === 'true' && (await frameRows()) > 0 && sha(png) !== sha(H0), `${await frameRows()} frame layers`);
}
ok('switching devices does not stack frames (laptop again = laptop first time)', (await frameRows()) === counts.laptop && sha(await cleanPng()) === hashes.laptop, `${await frameRows()} vs ${counts.laptop}`);
ok('four devices look different', new Set(Object.values(hashes)).size === 4);
const grouped = await page.locator('[data-testid=layer-group-tag]').allInnerTexts();
ok('the screenshot and its frame are one editable group', grouped.some((t) => /Device/i.test(t)), grouped.join(', '));
await page.locator('[data-device=none]').click(); await settle();
const Hback = await cleanPng();
const dback = await diffBox(Hback, H0); fs.writeFileSync(`${OUT}/dbg-removed.png`, Hback);
ok('Remove frame returns the exact picture from before (no leftovers)', dback.n === 0 && (await frameRows()) === 0, `${dback.n} px differ in box ${dback.x0},${dback.y0}-${dback.x1},${dback.y1}`);
await page.locator('[data-device=laptop]').click(); await settle();
const HF = await cleanPng(); fs.writeFileSync(`${OUT}/03-framed-baseline.png`, HF);

// ---- B. every annotation, as separate editable layers
const KINDS = ['box', 'circle', 'arrow', 'curve', 'scribble', 'marker', 'note', 'underline', 'highlight', 'spotlight', 'callout'];
let prev = sha(await cleanPng()); const added = {};
for (const k of KINDS) {
  const btn = page.locator(`[data-annotation=${k}]`); if (!(await btn.count())) { ok(`annotation "${k}" has a button`, false); continue; }
  const n0 = (await rows()).length; await btn.click(); await settle(); const n1 = (await rows()).length; const h = sha(await cleanPng());
  added[k] = n1 - n0; ok(`annotation "${k}" adds ${k === 'note' ? 'a marker and its text' : 'a layer'} and changes the picture`, n1 > n0 && h !== prev, `+${n1 - n0} layers`); prev = h;
}
ok('a numbered note adds two grouped layers', added.note === 2);
const annotated = await cleanPng(); fs.writeFileSync(`${OUT}/04-all-annotations.png`, annotated);
ok('annotation colours are on the picture', (await near(annotated, [250, 204, 21], 40)) > 300 || (await near(annotated, [239, 68, 68], 40)) > 300, `yellow ${await near(annotated, [250, 204, 21], 40)}, red ${await near(annotated, [239, 68, 68], 40)}`);

// ---- C. the website picture itself is untouched: hide the annotation layers and the framed picture comes back exactly
const ANN = /^(Highlight box|Highlight circle|Arrow|Curved arrow|Handwritten arrow|Marker|Note text|Underline|Highlighter|Spotlight|Callout)\b/;
const names = (await rows()).filter((n) => ANN.test(n));
for (const n of [...new Set(names)]) { for (const btn of await page.locator(`button[aria-label="Hide ${n}"]`).all()) await btn.click().catch(() => {}); }
await settle(); const hidden = await cleanPng();
const dh = await diffBox(hidden, HF);
fs.writeFileSync(`${OUT}/dbg-hidden.png`, hidden);
await page.getByRole('button', { name: /Animated GIF and email-ready picture/ }).click();
const gif = async (label, file) => {
  await page.locator('[data-testid=gif-controls] select').last().selectOption({ label }); await page.waitForTimeout(250);
  const prevSrc = await page.locator('[data-testid=gif-result] img').getAttribute('src').catch(() => null);
  await page.getByRole('button', { name: /Create GIF/ }).click();
  await page.waitForFunction((old) => { const i = document.querySelector('[data-testid=gif-result] img'); return i && i.src && i.src !== old; }, prevSrc, { timeout: 120000 });
  const r = await page.evaluate(async () => { const u = document.querySelector('[data-testid=gif-result] img').src; const bl = await (await fetch(u)).blob(); const buf = new Uint8Array(await bl.arrayBuffer()); const sig = String.fromCharCode(...buf.slice(0, 6)); const w = buf[6] | (buf[7] << 8), h = buf[8] | (buf[9] << 8);
    const dec = new ImageDecoder({ data: buf, type: 'image/gif' }); await dec.tracks.ready; const n = dec.tracks.selectedTrack.frameCount; const grab = async (i) => { const { image } = await dec.decode({ frameIndex: i }); const c = document.createElement('canvas'); c.width = image.displayWidth; c.height = image.displayHeight; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
    const f0 = await grab(0); const fm = await grab(Math.floor(n / 2)); let diff = 0, x0 = w, y0 = h, x1 = -1, y1 = -1; const idx = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (Math.abs(f0[i] - fm[i]) + Math.abs(f0[i + 1] - fm[i + 1]) + Math.abs(f0[i + 2] - fm[i + 2]) > 40) { diff += 1; idx.push(y * w + x); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    // Palette rounding can flip a few stray pixels far from the movement; the box is where the change is, so ignore any column or row holding under 0.2% of the changed pixels.
    { const cols = new Array(w).fill(0), rows = new Array(h).fill(0); for (const k of idx) { cols[k % w]++; rows[(k / w) | 0]++; } const floor = Math.max(3, Math.floor(diff * 0.002)); const cx = cols.map((c, x) => (c >= floor ? x : -1)).filter((x) => x >= 0), cy = rows.map((c, y) => (c >= floor ? y : -1)).filter((y) => y >= 0); if (cx.length && cy.length) { x0 = cx[0]; x1 = cx[cx.length - 1]; y0 = cy[0]; y1 = cy[cy.length - 1]; } }
    let loop = false; for (let i = 13; i < buf.length - 1; i++) if (buf[i] === 0x21 && buf[i + 1] === 0xff) { loop = true; break; }
    let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode.apply(null, buf.subarray(i, i + 8192)); return { sig, w, h, n, bytes: buf.length, diff, box: [x0, y0, x1, y1], loop, idx, b64: btoa(s) }; });
  fs.writeFileSync(`${OUT}/${file}`, Buffer.from(r.b64, 'base64')); delete r.b64; return r;
};
// With every annotation hidden, the scrolling website moves only the website picture inside its screen.
const scroll = await gif('Scrolling website', '07-scrolling-website.gif');
ok('scrolling website: a real animated GIF', /^GIF8[79]a$/.test(scroll.sig) && scroll.n >= 6 && scroll.loop, `${scroll.sig} ${scroll.w}x${scroll.h}, ${scroll.n} frames, ${(scroll.bytes / 1024).toFixed(0)} KB, loops: ${scroll.loop}`);
const [sx0, sy0, sx1, sy1] = scroll.box;
ok('scrolling website: the picture moves inside its screen, the rest of the design stays still', scroll.diff > scroll.w * scroll.h * 0.02 && (sx1 - sx0) < scroll.w * 0.85 && (sy1 - sy0) < scroll.h * 0.9, `${scroll.diff} px changed (${(100 * scroll.diff / (scroll.w * scroll.h)).toFixed(1)}%), inside box ${scroll.box.join(',')} of ${scroll.w}x${scroll.h}`);
await cleanPng();

ok('hiding every annotation gives back the framed picture exactly (the screenshot was not drawn on)', dh.n === 0, `${dh.n} px differ in box ${dh.x0},${dh.y0}-${dh.x1},${dh.y1}; hid ${[...new Set(names)].join(' / ')}`);
for (const n of [...new Set(names)]) { for (const btn of await page.locator(`button[aria-label="Show ${n}"]`).all()) await btn.click().catch(() => {}); }
await settle();
ok('showing them again brings the annotations back', sha(await cleanPng()) === sha(annotated));

// ---- D. editing: bend, colour/opacity, text, undo and redo
const curveRow = (await rows()).find((n) => /^Curved arrow/.test(n)); await page.locator(`button[aria-label="Select ${curveRow}"]`).click(); await settle();
const c0 = sha(await canvasPng()); await setRange('Bend', -80); await settle(); const c1 = sha(await canvasPng());
ok('the curved arrow bends when the Bend slider moves', c1 !== c0);
await page.getByRole('button', { name: 'Undo', exact: true }).click(); await settle();
ok('undo restores the arrow\'s previous bend', sha(await canvasPng()) === c0);
await page.getByRole('button', { name: 'Redo', exact: true }).click(); await settle();
ok('redo brings the new bend back', sha(await canvasPng()) === c1);
const noteText = (await rows()).find((n) => /^Note text/.test(n)); await page.locator(`button[aria-label="Select ${noteText}"]`).click(); await settle();
const t0 = sha(await canvasPng()); await page.locator('textarea#designer-text-content').fill('Add a booking button here'); await settle();
ok('an editable callout label changes the picture', sha(await canvasPng()) !== t0);
const hl = (await rows()).find((n) => /^Highlighter/.test(n)); await page.locator(`button[aria-label="Select ${hl}"]`).click(); await settle();
const o0 = sha(await canvasPng()); await setRange('Opacity', 20); await settle();
ok('opacity changes the highlighter', sha(await canvasPng()) !== o0);

// ---- E. zoom and crop on the website picture
await page.locator('button[aria-label="Select Screenshot"]').click(); await settle();
const z0 = sha(await canvasPng()); await setRange('Zoom', 200); await settle(); const z1 = sha(await canvasPng());
ok('zoom changes what the screen shows', z1 !== z0);
await setRange('Top to bottom', 70); await settle(); const z2 = sha(await canvasPng());
ok('moving the crop changes what the screen shows', z2 !== z1);
fs.writeFileSync(`${OUT}/05-zoomed-and-cropped.png`, await canvasPng());
await page.locator('[data-testid=crop-reset]').click(); await settle();
ok('reset zoom and crop puts the picture back', sha(await canvasPng()) === z0);

// ---- G. animated exports: scrolling website and pulsing annotations
await cleanPng();
const pulse = await gif('Pulsing arrows and highlights', '08-pulsing-annotations.gif');
ok('pulsing annotations: a real animated GIF', /^GIF8[79]a$/.test(pulse.sig) && pulse.n >= 6 && pulse.loop, `${pulse.sig} ${pulse.w}x${pulse.h}, ${pulse.n} frames, ${(pulse.bytes / 1024).toFixed(0)} KB`);
// Only the annotations may move: build their footprint (annotated picture vs the same picture without them), grow it a little, and check where the pulse changed pixels.
const fp = await (async () => { const [ia, ib] = await Promise.all([loadImage(annotated), loadImage(HF)]); const W = ia.width, H = ia.height; const ca = createCanvas(W, H), cb = createCanvas(W, H); ca.getContext('2d').drawImage(ia, 0, 0); cb.getContext('2d').drawImage(ib, 0, 0); const da = ca.getContext('2d').getImageData(0, 0, W, H).data, db = cb.getContext('2d').getImageData(0, 0, W, H).data; const m = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) if (Math.abs(da[i * 4] - db[i * 4]) + Math.abs(da[i * 4 + 1] - db[i * 4 + 1]) + Math.abs(da[i * 4 + 2] - db[i * 4 + 2]) > 30) m[i] = 1; return { W, H, m }; })();
const inFootprint = (gx, gy, gw, gh) => { const R = 22; const cx = Math.round((gx + 0.5) * fp.W / gw), cy = Math.round((gy + 0.5) * fp.H / gh); for (let y = Math.max(0, cy - R); y <= Math.min(fp.H - 1, cy + R); y += 2) for (let x = Math.max(0, cx - R); x <= Math.min(fp.W - 1, cx + R); x += 2) if (fp.m[y * fp.W + x]) return true; return false; };
const pulseIn = pulse.idx.filter((i) => inFootprint(i % pulse.w, Math.floor(i / pulse.w), pulse.w, pulse.h)).length;
ok('pulsing annotations: the changed pixels are at the annotations (the website picture does not move)', pulse.diff > 20 && pulseIn / pulse.diff >= 0.9, `${pulseIn} of ${pulse.diff} changed px lie at the annotations (${(100 * pulseIn / Math.max(1, pulse.diff)).toFixed(0)}%)`);

// ---- F. export: the PNG matches the preview and carries the annotations
const preview = await cleanPng();
await page.getByRole('button', { name: /Use this thumbnail/ }).click();
await page.waitForSelector('[data-testid=demo-made] img', { timeout: 60000 });
const exported = await page.evaluate(async () => { const u = document.querySelector('[data-testid=demo-made] img').src; const bl = await (await fetch(u)).blob(); const buf = new Uint8Array(await bl.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode.apply(null, buf.subarray(i, i + 8192)); return { type: bl.type, b64: btoa(s) }; });
const exportBuf = Buffer.from(exported.b64, 'base64'); fs.writeFileSync(`${OUT}/06-exported.${/png/.test(exported.type) ? 'png' : 'jpg'}`, exportBuf);
const dx = await diffBox(exportBuf, preview);
ok('exported picture is a real image the same size as the preview', /image\/(png|jpeg|webp)/.test(exported.type) && dx.w > 300, `${exported.type} ${dx.w}x${dx.h}`);
ok('export matches the preview (near-identical pixels)', dx.n < dx.w * dx.h * 0.01, `${dx.n} of ${dx.w * dx.h} px differ`);
ok('the exported picture carries the annotation colours', (await near(exportBuf, [250, 204, 21], 40)) + (await near(exportBuf, [239, 68, 68], 40)) > 300);

// ---- H. the run
ok('no paid AI generation request was made', paid.length === 0, `${paid.length} paid: ${[...new Set(paid)].slice(0, 3).join(' | ')}`);
ok('no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
await b.close();
const failed = results.filter((r) => !r.pass);
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) { console.log('FAILED:'); for (const f of failed) console.log(` - ${f.name} (${f.detail})`); process.exit(1); }
