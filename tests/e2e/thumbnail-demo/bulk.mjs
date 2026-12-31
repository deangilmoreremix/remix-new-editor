/* global process, console, performance, document, window, URL */
// Bulk personalized thumbnails in a REAL browser, with the real engine, free (no network beyond the local dev server).
//   node tests/e2e/thumbnail-demo/bulk.mjs --out /some/dir [--sizes 6,10,100,1000] [--url http://localhost:3100]
// Measures time and JS heap, the highest number of jobs ever running at once, and checks for every contact that the
// headline names that contact, that no contact received another contact's pictures, that cancel and retry work, and
// that a job which fails is isolated and finished by Retry. Needs PLAYWRIGHT_MODULE (path to playwright) set.
import fs from 'node:fs'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './bulk-out'); const SIZES = arg('sizes', '6,10,100,1000').split(',').map(Number); const URL_ = arg('url', 'http://localhost:3100');
fs.mkdirSync(OUT, { recursive: true });
const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc'] } : {}));
const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
const base = 'src/features/personalization/components/social-publishing/thumbnail/designer';
const report = await page.evaluate(async ({ base, SIZES }) => {
  const P = await import(`/${base}/personalized/index.ts`); const A = await import(`/${base}/designerAssets.ts`); const E = await import(`/${base}/exportImage.ts`);
  await P.ensureTemplateFonts();
  // A pool of real, distinct pictures (the repo's own). Each contact is given ONE logo and ONE site picture from the pool.
  const pool = {
    logos: ['/icon-512.png', '/academy/07-ai-product-photography/images/perfume-bottle-studio.jpg', '/academy/05-ai-avatars-and-influencers/images/emma-master.jpg', '/academy/09-ai-real-estate-staging/images/staged-bedroom-luxury.jpg', '/academy/10-ai-headshots-and-portraits/images/corporate-executive-headshot.jpg', '/academy/09-ai-real-estate-staging/images/staged-living-room.jpg'],
    shots: ['/landing-previews/app-window.jpg', '/academy/09-ai-real-estate-staging/images/staged-living-room.jpg', '/academy/07-ai-product-photography/images/perfume-bottle-studio.jpg'],
    presenter: '/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg',
  };
  const cache = new Map(); let loads = 0; const sizes = {};
  const get = async (u) => { if (!cache.has(u)) { loads++; const p = A.loadImage(u).then((im) => { const s = A.naturalSize(im); sizes[u] = { w: s.w, h: s.h }; return im; }); cache.set(u, p); } return cache.get(u); };
  const urls = [...pool.logos, ...pool.shots, pool.presenter]; await Promise.all(urls.map(get));
  const imgs = {}; for (const u of urls) imgs[u] = await get(u);
  const measure = A.makeMeasure();
  const FIRST = ['Priya', 'Marcus', 'Elena', 'Kenji', 'Amara', 'Lucas', 'Sofia', 'Omar', 'Hannah', 'Diego', 'Mei', 'Noah', 'Zainab', 'Felix', 'Ingrid', 'Tariq', 'Chloe', 'Anders', 'Lucia', 'Ravi'];
  const LAST = ['Nair', 'Webb', 'Rossi', 'Tanaka', 'Okafor', 'Meyer', 'Garcia', 'Haddad', 'Lindqvist', 'Costa', 'Chen', 'Walsh', 'Bello', 'Novak', 'Berg', 'Khan', 'Dubois', 'Holm', 'Ferrari', 'Patel'];
  const BIZ = ['Nair Dental', 'Webb & Sons Plumbing', 'Rossi Trattoria', 'Tanaka Auto', 'Okafor Fitness', 'Meyer Realty', 'Garcia Salon', 'Haddad Law', 'Lindqvist Studio', 'Costa Bakery', 'Chen Print Shop', 'Walsh Roofing'];
  const INDUSTRY = ['dental', 'home-services', 'restaurant', 'automotive', 'fitness', 'real-estate', 'beauty', 'legal', 'agency', 'restaurant', 'ecommerce', 'home-services'];
  const COLORS = ['#0e7490', '#b45309', '#be123c', '#4d7c0f', '#6d28d9', '#0369a1', '#c2410c', '#0f766e'];
  const contact = (i) => {
    const f = FIRST[i % FIRST.length], l = LAST[(i * 7 + 3) % LAST.length], k = (i * 5 + 1) % BIZ.length; const biz = `${BIZ[k]}${i >= BIZ.length ? ` ${Math.floor(i / BIZ.length) + 1}` : ''}`;
    return { key: `c${i}`, first: f, last: l, biz, logo: pool.logos[i % pool.logos.length], shot: pool.shots[i % pool.shots.length],
      data: { ...P.SAMPLE_DATA, isSample: false, firstName: f, lastName: l, fullName: `${f} ${l}`, businessName: biz, website: `https://site${i}.example`, domain: `site${i}.example`, industry: INDUSTRY[k], location: '', offer: i % 3 === 0 ? `${10 + (i % 4) * 5}% off` : '', cta: 'Watch your video', durationSeconds: 90, brandColor: COLORS[i % COLORS.length], logoUrl: pool.logos[i % pool.logos.length], screenshotUrl: pool.shots[i % pool.shots.length], presenterUrl: pool.presenter, photoUrls: [pool.shots[(i + 1) % pool.shots.length]], productUrls: [], serviceUrls: [], beforeUrl: '', afterUrl: '' } };
  };
  const tpls = ['website-spotlight', 'personal-greeting', 'brand-spotlight', 'special-offer', 'agency-pitch', 'follow-up'].map((id) => P.getTemplate(id));
  const heap = () => (performance.memory ? performance.memory.usedJSHeapSize : 0);
  const sha = async (blob) => { const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()); return [...new Uint8Array(d)].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join(''); };
  const toB64 = (blob) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(blob); });
  const out = {};
  for (const N of SIZES) {
    const contacts = Array.from({ length: N }, (_, i) => contact(i));
    const items = contacts.map((c, i) => ({ key: c.key, input: { c, tpl: tpls[i % tpls.length] } }));
    const failOnce = new Set(N >= 10 ? [items[2].key, items[Math.floor(N / 2)].key] : []); const failedAlready = new Set();
    let running = 0, peak = 0; const keep = {}; const checks = { headlineNamesContact: 0, wrongPictures: 0, unresolvedTokens: 0, missingAssetUsed: 0 };
    const run = async ({ c, tpl }, ctx) => {
      running++; peak = Math.max(peak, running);
      try {
        if (failOnce.has(ctx.key) && !failedAlready.has(ctx.key)) { failedAlready.add(ctx.key); throw new Error('simulated failure'); }
        const comp = P.compileThumbnail(tpl, c.data, { width: 1280, height: 720, measure, assetSizes: sizes });
        // personalization checks on the compiled design: the contact's own words and only the contact's own pictures
        const words = comp.project.layers.filter((l) => l.kind === 'text').map((l) => l.text).join(' | ');
        const own = comp.project.layers.filter((l) => l.kind === 'image').map((l) => l.src).filter(Boolean);
        const allowed = new Set([c.logo, c.shot, pool.presenter, c.data.photoUrls[0]]);
        const wrong = own.filter((s) => !allowed.has(s) && !String(s).startsWith('data:'));
        if (wrong.length) checks.wrongPictures++;
        if (/\{\{|\}\}|undefined|null|NaN/.test(words)) checks.unresolvedTokens++;
        if (words.includes(c.first) || words.includes(c.biz) || words.includes(c.data.domain)) checks.headlineNamesContact++;
        const r = await E.exportProject(comp.project, imgs, { format: 'image/jpeg', maxBytes: 150_000, width: 600 });
        const blob = r.blob ?? (await (await fetch(r.dataUrl)).blob());
        const hash = await sha(blob);
        if (N <= 10 || ctx.key === 'c0' || +ctx.key.slice(1) % Math.max(1, Math.floor(N / 8)) === 0) keep[ctx.key] = { b64: await toB64(blob), words, hash };
        return { hash, bytes: blob.size, words };
      } finally { running--; }
    };
    if (window.gc) window.gc(); const h0 = heap(); const t0 = performance.now(); const heaps = []; let progressCalls = 0;
    const res = await P.runBatch({ items, run, concurrency: 2, onProgress: (d) => { progressCalls++; if (d % Math.max(1, Math.floor(N / 10)) === 0) heaps.push(heap()); } });
    const t1 = performance.now();
    const failed1 = res.filter((r) => r.status === 'failed').length;
    // retry only what failed
    const again = P.retryable(items, res); const res2 = again.length ? await P.runBatch({ items: again, run, concurrency: 2 }) : [];
    const merged = res.map((r) => res2.find((x) => x.key === r.key) || r);
    const done = merged.filter((r) => r.status === 'done'); const hashes = new Set(done.map((r) => r.result.hash));
    const bytes = done.map((r) => r.result.bytes);
    // Two contacts may legitimately get the same picture when everything visible is the same (same words, same template).
    // The failure to catch is the opposite: the same picture for contacts whose words differ, or different pictures for the same words.
    const byHash = new Map(); for (const r of done) { const k = r.result.hash; (byHash.get(k) || byHash.set(k, new Set()).get(k)).add(r.result.words); }
    const sameImageDifferentWords = [...byHash.values()].filter((w) => w.size > 1).length;
    const byWords = new Map(); for (const r of done) { const k = r.result.words; (byWords.get(k) || byWords.set(k, new Set()).get(k)).add(r.result.hash); }
    const sameWordsDifferentImage = [...byWords.values()].filter((h) => h.size > 1).length;
    if (window.gc) window.gc(); const h1 = heap();
    const entry = { N, seconds: +((t1 - t0) / 1000).toFixed(2), msPerThumb: +((t1 - t0) / N).toFixed(1), thumbsPerSecond: +(N / ((t1 - t0) / 1000)).toFixed(1), failedFirstPass: failed1, retried: again.length, doneAfterRetry: done.length, distinctOutputs: hashes.size, sameImageDifferentWords, sameWordsDifferentImage,
      peakConcurrentJobs: peak, imageLoads: loads, distinctImagesInPool: urls.length, heapStartMB: +(h0 / 1048576).toFixed(1), heapPeakMB: +(Math.max(h0, ...heaps) / 1048576).toFixed(1), heapEndMB: +(h1 / 1048576).toFixed(1),
      avgKB: +(bytes.reduce((a, c) => a + c, 0) / bytes.length / 1024).toFixed(1), maxKB: +(Math.max(...bytes) / 1024).toFixed(1), progressCalls, checks, kept: keep };
    // cancel run (100 and up): abort part-way, check statuses, then finish the rest with retry
    if (N >= 100) {
      const ac = new AbortController(); let finished = 0; const items2 = items.slice(0, 100); const ran = new Set();
      const run2 = async (inp, ctx) => { ran.add(ctx.key); const r = await run(inp, ctx); finished++; if (finished === 40) ac.abort(); return r; };
      failOnce.clear();
      const c1 = await P.runBatch({ items: items2, run: run2, concurrency: 2, signal: ac.signal });
      const cancelled = c1.filter((r) => r.status === 'cancelled').length, doneC = c1.filter((r) => r.status === 'done').length;
      const rest = P.retryable(items2, c1); const c2 = await P.runBatch({ items: rest, run, concurrency: 2 });
      entry.cancel = { total: 100, doneBeforeCancel: doneC, cancelled, startedAfterCancel: ran.size - doneC, resumedAndDone: c2.filter((r) => r.status === 'done').length, finalDone: doneC + c2.filter((r) => r.status === 'done').length };
    }
    out[N] = entry;
  }
  return out;
}, { base, SIZES });
for (const [N, e] of Object.entries(report)) {
  const d = `${OUT}/n${N}`; fs.mkdirSync(d, { recursive: true });
  for (const [k, v] of Object.entries(e.kept)) { fs.writeFileSync(`${d}/${k}.jpg`, Buffer.from(v.b64, 'base64')); v.b64 = undefined; }
}
fs.writeFileSync(`${OUT}/bulk-report.json`, JSON.stringify({ report, pageErrors: errors.slice(0, 10) }, null, 1));
for (const [N, e] of Object.entries(report)) { const { kept, ...r } = e; console.log(N, JSON.stringify(r)); }
console.log('pageErrors', errors.length); await b.close();
