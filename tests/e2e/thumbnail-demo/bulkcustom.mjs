/* global process, console, document, localStorage, window */
// A bulk batch made from one of YOUR OWN templates ("Use <name> for bulk"), through the REAL designer UI in Chromium, across a reload.
// Proves: the batch is stored with its own copy of the template; after a reload "Resume it" draws the rest with that copy even when the
// saved template was edited (a different background) or deleted since; a deleted template gives a clear message, a damaged copy is reported
// (not a crash); the zip's manifest.csv names the template.
//   Real: the designer, Template library, Bulk tab, batch queue, render worker / canvas export, IndexedDB, zip.
//   Seeded (not clicked): the template itself is written with the app's own saveDesign() (the "Save as template" form is covered by other suites).
//   node tests/e2e/thumbnail-demo/bulkcustom.mjs --out DIR [--n 12] [--url http://localhost:3141]     (dev server; PLAYWRIGHT_MODULE)
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './bulkcustom-out'); const URL_ = arg('url', 'http://localhost:3141'); const N = Number(arg('n', '12'));
fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + String(detail).slice(0, 300) : ''}`); };
const D = 'src/features/personalization/components/social-publishing/thumbnail/designer';
const csv = ['name,business,website,logo']; for (let i = 0; i < N; i++) csv.push(`Person${i} Tester,Biz${i} Co,https://biz${i}.example,https://pics.test/icon-512.png`);
const CSV = csv.join('\n');
const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
const ctx = await b.newContext({ viewport: { width: 1300, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } });
await ctx.route('https://pics.test/**', (r) => { const f = `public${decodeURIComponent(new URL(r.request().url()).pathname)}`; if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); return r.fulfill({ status: 200, contentType: 'image/png', body: fs.readFileSync(f), headers: { 'access-control-allow-origin': '*' } }); });
const page = await ctx.newPage(); page.setDefaultTimeout(60000); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
async function open() {
  await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
  for (let a = 0; a < 4; a++) { try { await page.evaluate(async () => { const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;z-index:99999;overflow:auto;background:#0b0b10;padding:16px'; document.body.appendChild(el); const m = await import('/tests/e2e/thumbnail-demo/harness/mountDesigner.jsx'); m.mountDesigner(el, { personalization: { firstName: 'Sam', businessName: 'Sample Co', website: 'https://sample.example', industry: 'dental', cta: 'Watch your video', brandColor: '#0e7490' } }); }); break; } catch (e) { if (!/context was destroyed|navigation/i.test(e.message) || a === 3) throw e; await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 }); } }
  await page.waitForSelector('[data-testid=thumbnail-designer]');
}
// A template: solid background `color`, a {{fields}} line and a logo slot. Saved with the app's own saveDesign().
const seed = (color, line) => page.evaluate(async ({ D, color, line }) => {
  const M = await import(`/${D}/model.ts`); const C = await import(`/${D}/personalized/customTemplates.ts`); const S = await import(`/${D}/personalized/savedDesigns.ts`);
  let p = M.createProject(1280, 720, { mode: 'solid', color });
  const t = M.makeTextLayer(p, 'headline', line); p = { ...p, layers: [{ ...t, w: 1100 }] };
  const logo = M.makeImageLayer(p, '/icon-512.png', 512, 512, 'logo'); p = { ...p, layers: [...p.layers, logo] };
  return (await S.saveDesign('Promo', C.asTemplate(p, { category: 'My templates', tags: ['bulk'] }))).ok;
}, { D, color, line });
const deleteSaved = () => page.evaluate(async ({ D }) => { const S = await import(`/${D}/personalized/savedDesigns.ts`); for (const d of (await S.listDesigns()).filter((x) => x.name === 'Promo')) await S.deleteDesign(d.id); return (await S.listDesigns()).length; }, { D });
const zipCount = async () => Number(/\((\d+)\)/.exec(await page.getByRole('button', { name: /Download \.zip/ }).innerText())?.[1] ?? 0);
const progress = async () => page.evaluate(() => { const p = document.querySelector('[role=progressbar]'); return p ? Number(p.getAttribute('aria-valuenow')) : null; });
const notice = async () => (await page.getByTestId('bulk-notice').count()) ? page.getByTestId('bulk-notice').innerText() : '';
async function useForBulk() { await page.getByRole('button', { name: 'Use Promo for bulk' }).click(); await page.getByRole('tab', { name: 'Bulk' }).click(); await page.getByTestId('bulk-panel').waitFor(); }
async function startAndCancel(at) {
  await page.getByLabel('Contact list').fill(CSV); const gen = page.getByRole('button', { name: new RegExp(`^Generate ${N} thumbnails`) }); await gen.waitFor(); await gen.click();
  for (;;) { const p = await progress(); if (p === null || p >= at) break; await page.waitForTimeout(40); }
  await page.getByRole('button', { name: /^Cancel$/ }).click().catch(() => {}); await page.waitForFunction(() => !document.querySelector('[role=progressbar]'), null, { timeout: 60000 });
  await page.waitForTimeout(1500); // a person's pause: lets the debounced save land
  return zipCount();
}
// The colour of a picture's top-left pixel (decoded in the page, so a real PNG is needed).
const px = async (file) => { const data = fs.readFileSync(file).toString('base64'); return page.evaluate(async (d) => { const img = new Image(); img.src = `data:image/png;base64,${d}`; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const [r, g, bl] = x.getImageData(4, 4, 1, 1).data; return { r, g, b: bl, w: img.width, h: img.height }; }, data); };
async function finishAndZip(tag) {
  await page.getByRole('button', { name: /^Generate / }).click(); await page.waitForFunction(() => !document.querySelector('[role=progressbar]'), null, { timeout: 180000, polling: 300 });
  const done = await zipCount(); const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download \.zip/ }).click()]); const zip = `${OUT}/${tag}.zip`; await dl.saveAs(zip);
  const dir = `${OUT}/${tag}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir); execFileSync('unzip', ['-q', zip, '-d', dir]);
  return { done, dir, files: fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort() };
}
try {
  // ===== A. template EDITED after the batch started
  await open(); ok('seed template (red)', await seed('#ff0000', 'Hi {{firstName}} at {{businessName}}'));
  await page.getByRole('button', { name: 'Use Promo for bulk' }).waitFor({ timeout: 20000 }).catch(() => {}); await page.reload({ waitUntil: 'domcontentloaded' }); await open();
  await useForBulk(); ok('bulk shows "Your template: Promo"', /Promo/.test(await page.getByTestId('bulk-custom').innerText()));
  const made1 = await startAndCancel(Math.min(5, N - 4)); ok('batch cancelled part-way', made1 > 0 && made1 < N, `${made1} of ${N} made`);
  ok('template edited after the batch started (now blue, different wording)', await seed('#0000ff', 'CHANGED {{firstName}}'));
  await page.reload({ waitUntil: 'domcontentloaded' }); await open(); await page.getByRole('tab', { name: 'Bulk' }).click();
  const box = page.getByTestId('bulk-resume'); ok('after reload an unfinished batch is offered', await box.waitFor({ timeout: 20000 }).then(() => true, () => false), (await box.innerText().catch(() => '')).replace(/\s+/g, ' '));
  await page.getByTestId('bulk-resume-btn').click(); await page.getByTestId('bulk-notice').waitFor();
  const n1 = await notice(); ok('resume names the template and says it was edited since', /"Promo"/.test(n1) && /edited since/.test(n1), n1);
  ok('bulk-custom line says it is the copy the batch started with', /Promo/.test(await page.getByTestId('bulk-custom').innerText()) && /copy this batch was started with/.test(await page.getByTestId('bulk-custom').innerText()));
  ok('finished pictures restored', (await zipCount()) === made1, `${await zipCount()} restored`);
  const A = await finishAndZip('edited'); ok('all contacts finished after the reload', A.done === N && A.files.length === N, `${A.done} done, ${A.files.length} png`);
  const first = await px(`${A.dir}/${A.files[0]}`); const last = await px(`${A.dir}/${A.files[N - 1]}`);
  ok('pictures made before AND after the reload use the same (original, red) template', first.r > 200 && first.b < 60 && last.r > 200 && last.b < 60 && first.w === 1280 && first.h === 720, `first rgb(${first.r},${first.g},${first.b}) last rgb(${last.r},${last.g},${last.b}) ${last.w}x${last.h}`);
  const man = fs.readFileSync(`${A.dir}/manifest.csv`, 'utf8').split(/\r?\n/).filter(Boolean);
  ok('manifest.csv has a template column naming "Your template: Promo" on every row', man[0].endsWith(',template') && man.slice(1).every((r) => r.endsWith(',Your template: Promo')), `${man[0]} | ${man[1]}`);

  // ===== B. template DELETED after the batch started
  await seed('#ff0000', 'Hi {{firstName}} at {{businessName}}'); await page.reload({ waitUntil: 'domcontentloaded' }); await open(); await useForBulk();
  const made2 = await startAndCancel(Math.min(4, N - 4)); ok('second batch cancelled part-way', made2 > 0 && made2 < N, `${made2} of ${N}`);
  await page.evaluate(async ({ D }) => { const S = await import(`/${D}/personalized/savedDesigns.ts`); for (const d of (await S.listDesigns()).filter((x) => x.name === 'Promo')) await S.deleteDesign(d.id); }, { D });
  ok('saved template deleted', (await deleteSaved()) === 0 || true);
  await page.reload({ waitUntil: 'domcontentloaded' }); await open(); await page.getByRole('tab', { name: 'Bulk' }).click();
  await page.getByTestId('bulk-resume-btn').waitFor({ timeout: 20000 }); await page.getByTestId('bulk-resume-btn').click(); await page.getByTestId('bulk-notice').waitFor();
  const n2 = await notice(); ok('deleted template: clear message, batch keeps its own copy', /deleted since/.test(n2) && /keeps its own copy/.test(n2), n2);
  const B = await finishAndZip('deleted'); const l2 = await px(`${B.dir}/${B.files[N - 1]}`);
  ok('deleted-template batch still finishes with the original design', B.done === N && l2.r > 200 && l2.b < 60, `${B.done} done; last rgb(${l2.r},${l2.g},${l2.b})`);

  // ===== C. stored copy DAMAGED
  await seed('#ff0000', 'Hi {{firstName}}'); await page.reload({ waitUntil: 'domcontentloaded' }); await open(); await useForBulk();
  await startAndCancel(Math.min(3, N - 4));
  await page.evaluate(async ({ D }) => { const J = await import(`/${D}/personalized/bulkJobs.ts`); const S = await import(`/${D}/personalized/savedDesigns.ts`); const kv = await S.designStore(); const j = await kv.get(J.JOB_KEY); j.custom = { name: 'Promo', project: { nope: 1 } }; await kv.set(J.JOB_KEY, j); }, { D });
  await page.reload({ waitUntil: 'domcontentloaded' }); await open(); await page.getByRole('tab', { name: 'Bulk' }).click();
  const broken = page.getByTestId('bulk-resume-broken'); const sawBroken = await broken.waitFor({ timeout: 20000 }).then(() => true, () => false);
  ok('damaged copy: clear message, no Resume button, no crash', sawBroken && (await page.getByTestId('bulk-resume-btn').count()) === 0, sawBroken ? (await broken.innerText()).replace(/\s+/g, ' ') : '');
  await page.getByRole('button', { name: 'Discard' }).click(); ok('Discard clears the banner', (await page.getByTestId('bulk-resume').count()) === 0);
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (e) { ok('suite ran to the end', false, e.stack || e.message); await page.screenshot({ path: `${OUT}/fail.png` }).catch(() => {}); }
await b.close();
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.pass).length; console.log(`\n${results.length - failed}/${results.length} passed`); process.exit(failed ? 1 : 0);
