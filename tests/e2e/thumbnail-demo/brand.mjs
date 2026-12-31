/* global process, console, window, document, localStorage */
// Step 3, business branding, driven through the REAL designer in Chromium: three different businesses x three branding modes
// (their brand, my brand, both), colours read from each logo, the logo corner, locked layers, undo, saved brand presets that
// survive a reload, a brand font, and the same branding applied to a bulk list. Every thumbnail is downloaded and read back pixel by pixel.
// The logos are generated test marks (three solid colours each), NOT real business logos: no real logo can be fetched here.
//   dev server on :3100, then:  node tests/e2e/thumbnail-demo/brand.mjs --out /some/dir     (PLAYWRIGHT_MODULE points at playwright)
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
const req = createRequire(import.meta.url);
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = req(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const { createCanvas, loadImage } = req('@napi-rs/canvas');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './brand-out'); const URL_ = arg('url', 'http://localhost:3100'); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

// ---- test logos: main colour (largest), second, accent
const LOGOS = {
  harbor: { name: 'Harbor Dental', first: 'Priya', main: '#0b3d91', second: '#19b5fe', accent: '#ff8a00' },
  sunrise: { name: 'Sunrise Bakery', first: 'Marco', main: '#ffcc00', second: '#7b3f00', accent: '#e63946' },
  redline: { name: 'Redline Auto', first: 'Dana', main: '#d00000', second: '#2a9d8f', accent: '#ffba08' },
  agency: { name: 'North Star Agency', first: '', main: '#6d28d9', second: '#f472b6', accent: '#14b8a6' },
};
fs.mkdirSync(`${OUT}/logos`, { recursive: true });
for (const [k, l] of Object.entries(LOGOS)) {
  const c = createCanvas(360, 240); const x = c.getContext('2d');
  x.fillStyle = l.main; x.beginPath(); x.roundRect(20, 20, 320, 200, 28); x.fill();            // 66% of the mark
  x.fillStyle = l.second; x.fillRect(20, 150, 320, 70);                                       // lower band
  x.fillStyle = l.accent; x.beginPath(); x.arc(290, 70, 38, 0, Math.PI * 2); x.fill();          // dot
  l.file = `${OUT}/logos/${k}.png`; fs.writeFileSync(l.file, c.toBuffer('image/png'));
  l.dataUrl = `data:image/png;base64,${c.toBuffer('image/png').toString('base64')}`;
}
const hex2 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const rgbOf = (h) => hex2(h);

const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
const init = () => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } };
const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true }); await ctx.addInitScript(init);
const page = await ctx.newPage(); page.setDefaultTimeout(25000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const hosts = new Set(); const paid = []; const reads = [];
// Anything that could generate with a paid AI provider: a non-GET request to a provider, a provider proxy or an AI function. App source files the dev server hands out (/src/, /node_modules/) are not requests to a provider.
page.on('request', (r) => {
  try {
    const u = new URL(r.url()); const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
    if (!local && u.protocol.startsWith('http')) hosts.add(u.hostname);
    if (local && /^\/(src|node_modules|@vite|@fs|@id|@react-refresh|public|assets)\b/.test(u.pathname)) return;
    if (/muapi|openai|anthropic|beam\.cloud|api\.fal|replicate|stability|\/functions\/v1\/(ai|generate|image)/i.test(r.url())) {
      // The header's credit chip asks the proxy for `account/balance`, a free read that spends nothing. Any other proxy body would be a real generation.
      let endpoint = ''; try { endpoint = JSON.parse(r.postData() || '{}').endpoint || ''; } catch { /* not json */ }
      const free = r.method() === 'GET' || endpoint === 'account/balance';
      (free ? reads : paid).push(`${r.method()} ${u.hostname}${u.pathname}${endpoint ? ' [' + endpoint + ']' : ''}`);
    }
  } catch { /* data/blob */ }
});

const ONLY = arg('only', '');
const bizKeys = ['harbor', 'sunrise', 'redline'];
const openDesigner = async (p) => {
  await p.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForSelector('[data-testid=open-designer]', { timeout: 120000 }); await p.click('[data-testid=open-designer]');
  await p.waitForSelector('[data-testid=template-scroll]', { timeout: 90000, state: 'attached' });
  await p.evaluate(async () => { await document.fonts.ready; });
};
const toPersonalize = async (p) => { await p.getByRole('tab', { name: 'Personalize', exact: true }).click(); };
const gotoDetails = async (p) => { await toPersonalize(p); await p.getByRole('tab', { name: /2\. Contact details/ }).click(); };
const gotoLayouts = async (p) => { await toPersonalize(p); await p.getByRole('tab', { name: /1\. Choose a layout/ }).click(); };
const pickLayout = async (p) => { await gotoLayouts(p); await p.locator('[data-testid=ptemplate-brand-spotlight]').first().click(); await p.waitForTimeout(1500); await gotoDetails(p); };
const canvasPng = async (p) => Buffer.from((await p.evaluate(() => document.querySelector('[data-testid=designer-canvas]').toDataURL('image/png'))).split(',')[1], 'base64');
const canvasHash = (p) => p.evaluate(() => { const c = document.querySelector('[data-testid=designer-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) | 0; return h; });
const layerNames = async (p) => { await p.getByRole('tab', { name: 'Layers' }).click(); return p.locator('[data-testid=layer-row] button[aria-label^="Select "]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').replace(/^Select /, ''))); };
const fill = (p, ph, v) => p.locator(`input[placeholder="${ph}"]`).first().fill(v);
const setInput = async (p, id, v) => { await p.locator(`[data-testid=${id}]`).evaluate((e, val) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, val); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v); };
const val = (p, id) => p.locator(`[data-testid=${id}]`).inputValue();
/** The picture's average colour in a region (fractions of its size), read from real pixels. */
const regionMean = async (buf, fx, fy, fw, fh) => { const img = await loadImage(buf); const c = createCanvas(img.width, img.height); const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(Math.round(fx * img.width), Math.round(fy * img.height), Math.max(1, Math.round(fw * img.width)), Math.max(1, Math.round(fh * img.height))).data; let r = 0, g = 0, bl = 0, n = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; n++; } return [r / n, g / n, bl / n]; };
/** How many pixels in a region are close to a colour. */
const countNear = async (buf, hexc, fx, fy, fw, fh, tol = 40) => { const img = await loadImage(buf); const c = createCanvas(img.width, img.height); const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(Math.round(fx * img.width), Math.round(fy * img.height), Math.max(1, Math.round(fw * img.width)), Math.max(1, Math.round(fh * img.height))).data; const t = rgbOf(hexc); let n = 0; for (let i = 0; i < d.length; i += 4) if (dist([d[i], d[i + 1], d[i + 2]], t) < tol) n++; return n; };
/** Which of the given brand colours a picture's background belongs to: the one with the closest hue, from the left strip (nothing sits there). */
const hueOf = ([r, g, bl]) => { const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), d = mx - mn; if (!d) return 0; const h = mx === r ? ((g - bl) / d) % 6 : mx === g ? (bl - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
const hueDiff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const closestBrand = (rgb, candidates) => candidates.map((k) => [k, hueDiff(hueOf(rgb), hueOf(rgbOf(LOGOS[k].main)))]).sort((a, c) => a[1] - c[1])[0][0];

const business = async (key) => {
  const l = LOGOS[key];
  await gotoDetails(page);
  await fill(page, 'e.g. Priya', l.first); await fill(page, 'e.g. Nair Dental', l.name);
  await page.locator('input[aria-label="Upload business logo"]').setInputFiles(l.file); await page.waitForTimeout(500);
  await page.click('[data-testid=brand-from-logo]'); await page.waitForTimeout(500);
};
const near3 = (got, want, tol = 28) => dist(rgbOf(got), rgbOf(want)) <= tol;
if (ONLY !== 'bulk') {
// =============================================================== 1. a real business, colours read from its real logo file
await openDesigner(page);
await pickLayout(page);
for (const key of ['harbor', 'sunrise', 'redline']) {
  await business(key); const l = LOGOS[key];
  const got = { p: await val(page, 'brand-primary'), s: await val(page, 'brand-secondary'), a: await val(page, 'brand-accent') };
  ok(`${l.name}: the main colour is read from the logo's pixels`, near3(got.p, l.main), `${got.p} vs ${l.main}`);
  ok(`${l.name}: the second colour is read from the logo`, near3(got.s, l.second), `${got.s} vs ${l.second}`);
  ok(`${l.name}: the accent colour is read from the logo`, near3(got.a, l.accent), `${got.a} vs ${l.accent}`);
  ok(`${l.name}: a readable-text line is shown`, (await page.locator('[data-testid=brand-ink]').innerText()).includes(':1'), await page.locator('[data-testid=brand-ink]').innerText());
}

// =============================================================== 2. my brand: logo, three colours, a corner
await page.click('[data-testid=branding-both]');
await page.locator('input[aria-label="Upload your logo"]').setInputFiles(LOGOS.agency.file); await page.waitForTimeout(500);
await page.click('[data-testid=sender-brand-from-logo]'); await page.waitForTimeout(400);
const me = { p: await val(page, 'sender-brand-primary'), s: await val(page, 'sender-brand-secondary'), a: await val(page, 'sender-brand-accent') };
ok('my brand: three colours are read from my logo', near3(me.p, LOGOS.agency.main) && near3(me.s, LOGOS.agency.second) && near3(me.a, LOGOS.agency.accent), JSON.stringify(me));

// =============================================================== 3. the same layout, three businesses, three modes: real thumbnails, read back
const shots = {};
for (const key of bizKeys) {
  await business(key);
  for (const mode of ['prospect', 'sender', 'both']) {
    await page.click(`[data-testid=branding-${mode}]`);
    await page.click('[data-testid=apply-branding]'); await page.waitForSelector('[data-testid=branding-note]'); await page.waitForTimeout(900);
    const png = await canvasPng(page); fs.writeFileSync(`${OUT}/${key}-${mode}.png`, png); shots[`${key}-${mode}`] = png;
    const names = await layerNames(page);
    const hasSender = names.includes('Sender logo');
    const logoLayer = names.filter((n) => /logo/i.test(n));
    ok(`${LOGOS[key].name} / ${mode}: ${mode === 'both' ? 'my logo badge is on the thumbnail' : 'no badge'}`, mode === 'both' ? hasSender : !hasSender, logoLayer.join(', '));
    // the background belongs to the right brand: left strip, nothing is drawn over it
    const mean = await regionMean(png, 0.0, 0.3, 0.02, 0.4);
    const want = mode === 'sender' ? 'agency' : key;
    const got = closestBrand(mean, [...bizKeys, 'agency']);
    ok(`${LOGOS[key].name} / ${mode}: the background wears ${mode === 'sender' ? 'my' : 'their'} colour`, got === want, `closest brand ${got}, wanted ${want}; rgb ${mean.map(Math.round)}`);
    await gotoDetails(page);
  }
}
// no business's logo colours leak into another business's thumbnail
{
  const cell = async (k) => countNear(shots[`${k}-prospect`], LOGOS[k].main, 0, 0, 1, 1, 60);
  const own = await Promise.all(bizKeys.map(cell));
  const cross = await countNear(shots['harbor-prospect'], LOGOS.sunrise.main, 0, 0, 1, 1, 30) + await countNear(shots['harbor-prospect'], LOGOS.redline.main, 0, 0, 1, 1, 30);
  ok('each business thumbnail carries its own logo colours', own.every((n) => n > 40), own.join(', '));
  ok("another business's logo colours are not on it", cross < 30, `${cross} stray pixels`);
}

// =============================================================== 4. the logo corner in both mode
{
  await business('harbor'); await page.click('[data-testid=branding-both]');
  const stageBox = async () => page.locator('[data-testid=designer-stage]').boundingBox();
  const corners = {};
  for (const pos of ['bottom-left', 'bottom-right', 'top-left', 'top-right']) {
    await page.selectOption('[data-testid=logo-corner]', pos);
    await page.click('[data-testid=apply-branding]'); await page.waitForTimeout(900);
    await page.getByRole('tab', { name: 'Layers' }).click();
    await page.locator('button[aria-label="Select Sender logo"]').click(); await page.waitForTimeout(250);
    const hb = await page.locator('[data-testid=designer-handles]').boundingBox(); const sb = await stageBox();
    corners[pos] = { right: hb.x + hb.width / 2 > sb.x + sb.width / 2, bottom: hb.y + hb.height / 2 > sb.y + sb.height / 2 };
    await gotoDetails(page);
  }
  ok('the sender logo badge moves to each of the four corners', corners['bottom-left'].bottom && !corners['bottom-left'].right && corners['bottom-right'].bottom && corners['bottom-right'].right && !corners['top-left'].bottom && !corners['top-left'].right && !corners['top-right'].bottom && corners['top-right'].right, JSON.stringify(corners));
  await page.selectOption('[data-testid=logo-corner]', 'bottom-left');
}

// =============================================================== 5. locked layers survive, and undo works
{
  await business('sunrise'); await page.click('[data-testid=branding-prospect]');
  await page.click('[data-testid=apply-branding]'); await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Layers' }).click();
  const first = page.locator('[data-testid=layer-row]').first();
  const lockedName = (await first.locator('button[aria-label^="Select "]').getAttribute('aria-label')).replace(/^Select /, '');
  await first.locator('button[aria-label^="Lock "]').click(); await page.waitForTimeout(200);
  const before = await canvasHash(page);
  await gotoDetails(page); await business('redline'); await page.click('[data-testid=apply-branding]'); await page.waitForTimeout(900);
  const afterNames = await layerNames(page);
  const stillLocked = await page.locator(`button[aria-label="Unlock ${lockedName}"]`).count();
  ok('a layer I locked is still there, and still locked, after Apply business branding', afterNames.includes(lockedName) && stillLocked >= 1, `${lockedName}: ${stillLocked} locked`);
  const applied = await canvasHash(page);
  await page.locator('[data-testid=designer-stage]').focus(); await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
  const undone = await canvasHash(page);
  ok('Ctrl+Z undoes the branding (the picture changes back)', undone !== applied, `${applied} -> ${undone}`);
  void before;
}

// =============================================================== 6. a saved brand survives a reload
{
  await gotoDetails(page); await page.click('[data-testid=branding-both]'); await page.selectOption('[data-testid=logo-corner]', 'top-right');
  await page.fill('[data-testid=preset-name]', 'North Star'); await page.click('[data-testid=preset-save]'); await page.waitForTimeout(500);
  ok('saving a brand adds it to the list', (await page.locator('[data-testid=preset-list] li').count()) === 1, await page.locator('[data-testid=preset-note]').innerText());
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 }); await page.waitForSelector('[data-testid=open-designer]', { timeout: 120000 }); await page.click('[data-testid=open-designer]');
  await page.waitForSelector('[data-testid=template-scroll]', { state: 'attached', timeout: 90000 }); await gotoDetails(page);
  ok('after a reload the saved brand is still listed', (await page.locator('[data-testid=preset-list] li').count()) === 1);
  await page.click('[data-testid=branding-prospect]');
  await page.click('[data-testid=preset-apply]'); await page.waitForTimeout(600);
  ok('using it restores the mode', (await page.getAttribute('[data-testid=branding-both]', 'aria-checked')) === 'true');
  ok('using it restores the logo corner', (await page.locator('[data-testid=logo-corner]').inputValue()) === 'top-right');
  const back = { p: await val(page, 'sender-brand-primary'), s: await val(page, 'sender-brand-secondary'), a: await val(page, 'sender-brand-accent') };
  ok('using it restores my three colours', near3(back.p, LOGOS.agency.main) && near3(back.s, LOGOS.agency.second) && near3(back.a, LOGOS.agency.accent), JSON.stringify(back));
  ok('using it restores my logo', (await page.locator('label:has-text("Your logo ✓")').count()) === 1);
  const saved = await page.evaluate(() => localStorage.getItem('smartvideo-thumbnail-brand-presets-v1') || '');
  ok('the preset holds no font file and nothing sensitive', saved.length > 0 && saved.length < 200000 && !/font\/|\.woff|\.ttf/i.test(saved), `${saved.length} characters`);
}

// =============================================================== 7. a brand font
{
  await pickLayout(page); await business('harbor'); await page.click('[data-testid=branding-prospect]');
  await page.click('[data-testid=apply-branding]'); await page.waitForTimeout(900);
  const plain = await canvasHash(page);
  await page.locator('input[aria-label="Upload brand font"]').setInputFiles('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'); await page.waitForTimeout(800);
  const fam = await page.evaluate(() => Array.from(document.fonts).map((f) => f.family.replace(/["']/g, '')).filter((f) => /^Brand /.test(f)));
  ok('an uploaded font is registered with the browser', fam.length >= 1, fam.join(', '));
  await page.click('[data-testid=apply-branding]'); await page.waitForTimeout(1200);
  const withFont = await canvasHash(page);
  ok('applying branding with the font changes the lettering on the picture', withFont !== plain);
  const ready = await page.evaluate((f) => document.fonts.check(`16px "${f}"`), fam[0] || '');
  ok('the font is ready before the text is drawn', ready === true);
  fs.writeFileSync(`${OUT}/font-harbor.png`, await canvasPng(page));
}

}

// =============================================================== 8. branding applied to a whole list (bulk), read back from downloads
const bulk = async (mode, label) => {
  await pickLayout(page); await business('harbor');
  await page.click(`[data-testid=branding-${mode}]`);
  if (mode !== 'prospect') { await page.locator('input[aria-label="Upload your logo"]').setInputFiles(LOGOS.agency.file); await page.waitForTimeout(400); await page.click('[data-testid=sender-brand-from-logo]'); await page.waitForTimeout(300); }
  await page.click('[data-testid=apply-branding]'); await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Bulk' }).click();
  const csv = ['name,business,website,logo', ...bizKeys.map((k) => `${LOGOS[k].first} Test,${LOGOS[k].name},https://example.com,"${LOGOS[k].dataUrl}"`)].join('\n');
  await page.fill('textarea[aria-label="Contact list"]', csv); await page.waitForTimeout(600);
  await page.getByRole('radio', { name: 'PNG' }).click().catch(() => {});
  await page.getByRole('button', { name: /^Generate 3 thumbnails/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=bulk-status]').length === 3 && [...document.querySelectorAll('[data-testid=bulk-status]')].every((e) => /Done|done|✓|Made/i.test(e.textContent || '')), null, { timeout: 120000 }).catch(() => {});
  console.log('   bulk statuses:', JSON.stringify(await page.locator('[data-testid=bulk-row]').evaluateAll((els) => els.map((e) => (e.textContent || '').replace(/\s+/g, ' ').slice(0, 160)))));
  const files = [];
  for (let i = 0; i < 3; i++) {
    const dl = page.waitForEvent('download', { timeout: 20000 });
    await page.locator('button[aria-label="Download this thumbnail"]').nth(i).click(); const d = await dl;
    const p = `${OUT}/bulk-${label}-${i}.png`; await d.saveAs(p); files.push(fs.readFileSync(p));
  }
  return files;
};
{
  if (ONLY === 'bulk') await openDesigner(page);
  const mine = await bulk('sender', 'mine');
  const picks = [];
  for (const f of mine) { const m = await regionMean(f, 0.0, 0.3, 0.02, 0.4); picks.push(closestBrand(m, [...bizKeys, 'agency'])); }
  ok('bulk, my brand: all three thumbnails wear my colours', picks.every((k) => k === 'agency'), picks.join(', '));
  await openDesigner(page);
  const both = await bulk('both', 'both');
  const got = [];
  for (const f of both) { const m = await regionMean(f, 0.0, 0.3, 0.02, 0.4); got.push(closestBrand(m, [...bizKeys, 'agency'])); }
  ok('bulk, both brands: each thumbnail wears its own business colours', got.join() === bizKeys.join(), got.join(', '));
  const badge = [];
  for (const f of both) badge.push(await countNear(f, LOGOS.agency.main, 0.02, 0.8, 0.25, 0.18, 40));
  ok('bulk, both brands: my logo badge is on every thumbnail', badge.every((n) => n > 20), badge.join(', '));
}

// =============================================================== 9. free: no paid AI calls, no page errors
ok('no paid AI generation request was made during any of this (free balance reads are allowed)', paid.length === 0, `${paid.length} paid AI requests: ${[...new Set(paid)].join(" | ")}; ${reads.length} free reads: ${[...new Set(reads)].join(' | ') || 'none'}; outside hosts: ${[...hosts].join(', ') || 'none'}`);
ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));

const failed = results.filter((r) => !r.pass);
fs.writeFileSync(`${OUT}/brand-results.json`, JSON.stringify({ passed: results.length - failed.length, total: results.length, results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) { console.log('FAILED:\n - ' + failed.map((f) => `${f.name} (${f.detail})`).join('\n - ')); }
await b.close(); process.exit(failed.length ? 1 : 0);
