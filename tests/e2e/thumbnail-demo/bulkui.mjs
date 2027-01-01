/* global process, console, document, localStorage, URL */
// Bulk at scale through the REAL designer UI (Bulk tab) in Chromium: N generated contacts pasted into the contact list, "Generate", Cancel part-way,
// Generate again (resume), a page reload part-way and "Resume it", then the zip. Reports measured time, JS heap, Chromium process memory and zip size.
//   Real: the designer, the Bulk tab, the bounded batch queue (concurrency 2), the render worker / canvas export, IndexedDB persistence, the zip.
//   Pictures are the repo's own same-origin pictures (no network, nothing paid).
//   node tests/e2e/thumbnail-demo/bulkui.mjs --out DIR [--n 1000] [--cancel-at 300] [--reload-at 600]      (dev server on :3100; PLAYWRIGHT_MODULE)
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './bulkui-out'); const URL_ = arg('url', 'http://localhost:3100'); const N = Number(arg('n', '1000')); const CANCEL_AT = Number(arg('cancel-at', '300')); const RELOAD_AT = Number(arg('reload-at', '600'));
fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + String(detail).slice(0, 260) : ''}`); };
const rssMB = () => { try { const out = execFileSync('ps', ['-eo', 'rss,args'], { encoding: 'utf8' }); let kb = 0; for (const l of out.split('\n')) if (/chrom/i.test(l) && /--user-data-dir|--type=|headless_shell|chrome-headless/.test(l)) kb += Number(l.trim().split(/\s+/)[0]) || 0; return +(kb / 1024).toFixed(0); } catch { return null; } };
// Contact pictures must be https links, so the repo's own pictures are served at https://pics.test (a Playwright stand-in for a picture host, CORS open).
const LOGOS = ['/icon-512.png', '/academy/07-ai-product-photography/images/perfume-bottle-studio.jpg', '/academy/05-ai-avatars-and-influencers/images/emma-master.jpg', '/academy/09-ai-real-estate-staging/images/staged-bedroom-luxury.jpg'];
const SHOTS = ['/landing-previews/app-window.jpg', '/academy/09-ai-real-estate-staging/images/staged-living-room.jpg'];
const csv = ['name,business,website,logo,screenshot,brand_color'];
for (let i = 0; i < N; i++) csv.push(`Person${i} Tester,Biz${i} Co,https://biz${i}.example,https://pics.test${LOGOS[i % LOGOS.length]},https://pics.test${SHOTS[i % SHOTS.length]},#${((i * 2654435) % 0xffffff).toString(16).padStart(6, '0')}`);
const CSV = csv.join('\n');
const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc'] } : {}));
const ctx = await b.newContext({ viewport: { width: 1300, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } });
await ctx.route('https://pics.test/**', (r) => { const f = `public${decodeURIComponent(new URL(r.request().url()).pathname)}`; if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); return r.fulfill({ status: 200, contentType: /png$/.test(f) ? 'image/png' : 'image/jpeg', body: fs.readFileSync(f), headers: { 'access-control-allow-origin': '*' } }); });
const page = await ctx.newPage(); page.setDefaultTimeout(120000); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/Supabase\] Missing required|status of 40[13]/.test(m.text())) errs.push(m.text()); }); // the dev server here has no Supabase keys: that notice and the 403 it causes are not the feature under test
let cdp = await ctx.newCDPSession(page);
const heap = async () => { try { await cdp.send('HeapProfiler.collectGarbage'); } catch { /* */ } const m = await cdp.send('Performance.getMetrics'); return +(m.metrics.find((x) => x.name === 'JSHeapUsedSize').value / 1048576).toFixed(1); };
const heapNoGc = async () => +((await cdp.send('Performance.getMetrics')).metrics.find((x) => x.name === 'JSHeapUsedSize').value / 1048576).toFixed(1);
async function open() {
  await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
  for (let a = 0; a < 4; a++) { try { await page.evaluate(async () => { const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;z-index:99999;overflow:auto;background:#0b0b10;padding:16px'; document.body.appendChild(el); const m = await import('/tests/e2e/thumbnail-demo/harness/mountDesigner.jsx'); m.mountDesigner(el, { personalization: { firstName: 'Sam', businessName: 'Sample Co', website: 'https://sample.example', industry: 'dental', cta: 'Watch your video', brandColor: '#0e7490' } }); }); break; } catch (e) { if (!/context was destroyed|navigation/i.test(e.message) || a === 3) throw e; await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 }); } }
  await page.waitForSelector('[data-testid=thumbnail-designer]');
  cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
}
const zipCount = async () => Number(/\((\d+)\)/.exec(await page.getByRole('button', { name: /Download \.zip/ }).innerText())?.[1] ?? 0);
const progress = async () => page.evaluate(() => { const p = document.querySelector('[role=progressbar]'); return p ? Number(p.getAttribute('aria-valuenow')) : null; });
const notice = async () => (await page.getByTestId('bulk-notice').count()) ? page.getByTestId('bulk-notice').innerText() : '';
const heapTrace = [];
try {
  await open();
  await page.getByTestId('ptemplate-website-spotlight').first().click(); await page.waitForSelector('[data-testid=personalize-applied]'); await page.waitForTimeout(1500);
  await page.getByRole('tab', { name: 'Bulk' }).click(); await page.getByTestId('bulk-panel').waitFor();
  const h0 = await heap(); const rss0 = rssMB();
  await page.getByLabel('Contact list').fill(CSV); await page.waitForTimeout(800);
  const genBtn = page.getByRole('button', { name: new RegExp(`^Generate ${N} thumbnails`) }); await genBtn.waitFor();
  ok(`${N} contacts parsed and offered for generation`, await genBtn.isEnabled());
  // ---- phase 1: run, cancel near CANCEL_AT
  const t0 = Date.now(); await genBtn.click();
  let p = 0; for (;;) { p = (await progress()) ?? p; if (p >= CANCEL_AT || (await progress()) === null) break; await page.waitForTimeout(100); if (heapTrace.length < 400 && p % 50 === 0) heapTrace.push([p, await heapNoGc()]); }
  await page.getByRole('button', { name: /^Cancel$/ }).click(); await page.waitForFunction(() => !document.querySelector('[role=progressbar]'), null, { timeout: 60000 });
  const t1 = Date.now(); const doneAtCancel = await zipCount(); const msg1 = await notice();
  ok(`Cancel at about ${CANCEL_AT} stops the run quickly`, doneAtCancel >= CANCEL_AT - 5 && doneAtCancel < CANCEL_AT + 40, `${doneAtCancel} made when stopped; "${msg1}"; ${((t1 - t0) / 1000).toFixed(1)} s`);
  const rssCancel = rssMB(); const hCancel = await heap();
  // ---- phase 2: resume (Generate again skips the finished ones), reload part-way
  const t2 = Date.now(); await page.getByRole('button', { name: /^Generate / }).click();
  let seenResumeStart = null; for (;;) { const q = await progress(); if (q !== null) { seenResumeStart ??= q; if (q >= RELOAD_AT - doneAtCancel && seenResumeStart !== null) { if (q + 0 >= RELOAD_AT) break; if (q >= RELOAD_AT) break; } } if (q === null && seenResumeStart !== null) break; await page.waitForTimeout(100); if (q !== null && q >= RELOAD_AT) break; }
  ok('Generate again after cancel starts from the finished ones (progress did not restart at 0)', seenResumeStart !== null && seenResumeStart >= doneAtCancel - 5, `first progress reading after resume: ${seenResumeStart} (cancel was at ${doneAtCancel})`);
  const madeBeforeReload = await progress(); await page.waitForTimeout(1500); // let any debounced save land, as a real person's pause would
  const tReloadAt = Date.now(); await page.reload({ waitUntil: 'domcontentloaded' }); await open();
  await page.getByTestId('ptemplate-website-spotlight').first().click(); await page.waitForSelector('[data-testid=personalize-applied]'); await page.waitForTimeout(1000);
  await page.getByRole('tab', { name: 'Bulk' }).click();
  const resumeBox = page.getByTestId('bulk-resume'); const hasResume = await resumeBox.waitFor({ timeout: 20000 }).then(() => true, () => false);
  const resumeText = hasResume ? await resumeBox.innerText() : '';
  const keptDone = Number(/(\d+) of (\d+) made/.exec(resumeText)?.[1] ?? 0);
  ok('After a reload mid-run, "Unfinished batch" is offered with the finished count', hasResume && keptDone > 0, `reloaded at progress ${madeBeforeReload} (total made so far about ${madeBeforeReload}); offered: "${resumeText.replace(/\s+/g, ' ').slice(0, 120)}"`);
  // Pictures are kept up to MAX_KEPT_BYTES (120 MB) in this browser; the rest are made again. So the restored count is min(made, what 120 MB holds).
  ok('The batch brought back holds the pictures the 120 MB keep-limit allows (the save waits at most 8 s)', keptDone > 0 && (keptDone >= Math.min(madeBeforeReload ?? 0, 100) || keptDone >= (madeBeforeReload ?? 0) - 120), `kept ${keptDone}, run was at ${madeBeforeReload}; the rest are simply made again`);
  await page.getByTestId('bulk-resume-btn').click(); await page.waitForTimeout(1500);
  const afterResumeZip = await zipCount(); ok('Resume it restores the finished pictures', afterResumeZip === keptDone, `${afterResumeZip} restored`);
  const t3 = Date.now(); await page.getByRole('button', { name: /^Generate / }).click();
  const firstP = await (async () => { for (let i = 0; i < 100; i++) { const q = await progress(); if (q !== null) return q; await page.waitForTimeout(50); } return null; })();
  ok('Generating after the reload continues from the restored pictures, not from zero', firstP !== null && firstP >= keptDone - 5, `first reading ${firstP}, restored ${keptDone}`);
  await page.waitForFunction(() => !document.querySelector('[role=progressbar]'), null, { timeout: 900000, polling: 500 });
  const t4 = Date.now(); const finalDone = await zipCount(); const finalMsg = await notice();
  ok(`All ${N} thumbnails finished after cancel + reload + resume`, finalDone === N && /All \d+ are ready/.test(finalMsg), `${finalDone} made; "${finalMsg}"`);
  const rssEnd = rssMB(); const hEnd = await heap();
  // ---- zip
  const tz0 = Date.now(); const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 300000 }), page.getByRole('button', { name: /Download \.zip/ }).click()]); const zipPath = `${OUT}/personalized-thumbnails.zip`; await dl.saveAs(zipPath); const tz1 = Date.now();
  const zipBytes = fs.statSync(zipPath).size; let entries = 0, names = [];
  try { const l = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' }).trim().split('\n'); entries = l.length; names = l; } catch { /* unzip missing */ }
  ok('The zip has one picture per contact plus manifest.csv', entries === N + 1 && names.includes('manifest.csv') && new Set(names).size === names.length, `${entries} entries, ${names.slice(0, 2).join(', ')} ...`);
  try { const tmp = `${OUT}/zip-check`; fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp); execFileSync('unzip', ['-q', zipPath, 'manifest.csv', names[0], names[N - 1]], { cwd: tmp }); const man = fs.readFileSync(`${tmp}/manifest.csv`, 'utf8').split(/\r?\n/).filter(Boolean); ok('manifest.csv lists every contact as done', man.length === N + 1 && man.slice(1).every((r) => /,done,/.test(r)), `${man.length - 1} rows, e.g. ${man[1].slice(0, 100)}`); const first = fs.readFileSync(`${tmp}/${names[0]}`); ok('first and last pictures are real PNGs', first.subarray(1, 4).toString() === 'PNG' && fs.readFileSync(`${tmp}/${names[N - 1]}`).subarray(1, 4).toString() === 'PNG'); } catch (e) { ok('zip contents readable', false, e.message); }
  const rep = { N, cancelAt: CANCEL_AT, reloadAt: RELOAD_AT, doneAtCancel, keptAfterReload: keptDone, zipBytes, zipMB: +(zipBytes / 1048576).toFixed(1), zipEntries: entries, avgKBperPicture: +(zipBytes / N / 1024).toFixed(1), secondsPhase1_toCancel: +((t1 - t0) / 1000).toFixed(1), secondsPhase2_toReload: +((tReloadAt - t2) / 1000).toFixed(1), secondsPhase3_afterReloadToDone: +((t4 - t3) / 1000).toFixed(1), totalGenerationSeconds: +(((t1 - t0) + (tReloadAt - t2) + (t4 - t3)) / 1000).toFixed(1), zipBuildSeconds: +((tz1 - tz0) / 1000).toFixed(1), jsHeapMB: { before: h0, atCancel: hCancel, afterAll: hEnd }, chromiumRssMB: { before: rss0, atCancel: rssCancel, afterAll: rssEnd }, heapTraceDuringPhase1: heapTrace, pageErrors: errs.slice(0, 5) };
  fs.writeFileSync(`${OUT}/bulkui-report.json`, JSON.stringify({ rep, results }, null, 1)); console.log(JSON.stringify(rep));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (e) { await page.screenshot({ path: `${OUT}/failure.png` }).catch(() => {}); ok('suite ran without throwing', false, e.stack || e.message); }
await b.close(); const failed = results.filter((r) => !r.pass); console.log(`\n${results.length - failed.length}/${results.length} passed`); process.exit(failed.length ? 1 : 0);
