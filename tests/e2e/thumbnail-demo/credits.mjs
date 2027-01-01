/* global process, console, document, window */
// Proves ordinary thumbnail work makes no hosted/AI calls: opens the demo page in a REAL browser, renders all 30 templates
// as JPEG stills and a few as email GIFs through the real engine, and lists EVERY network request the page made.
//   node tests/e2e/thumbnail-demo/credits.mjs --out /some/dir [--url http://localhost:3100]
// Passes only if every request went to the local server (page code and the repo's own pictures) and none looks like a
// function call, API call, storage upload or AI provider.
import fs from 'node:fs'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './credits-out'); const URL_ = arg('url', 'http://localhost:3100'); fs.mkdirSync(OUT, { recursive: true });
const origin = new URL(URL_).origin;
const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const reqs = []; let marking = false;
page.on('request', (r) => { reqs.push({ url: r.url(), method: r.method(), type: r.resourceType(), during: marking }); });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
const base = 'src/features/personalization/components/social-publishing/thumbnail/designer';
marking = true;
const res = await page.evaluate(async ({ base }) => {
  const P = await import(`/${base}/personalized/index.ts`); const A = await import(`/${base}/designerAssets.ts`); const E = await import(`/${base}/exportImage.ts`); const M = await import(`/${base}/personalized/exportMedia.ts`);
  await P.ensureTemplateFonts(); const measure = A.makeMeasure();
  const img = await A.loadImage('/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg'); const shot = await A.loadImage('/landing-previews/app-window.jpg'); const logo = await A.loadImage('/icon-512.png');
  const srcs = { '/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg': img, '/landing-previews/app-window.jpg': shot, '/icon-512.png': logo };
  const sizes = {}; for (const [u, im] of Object.entries(srcs)) { const s = A.naturalSize(im); sizes[u] = { w: s.w, h: s.h }; }
  const data = { ...P.SAMPLE_DATA, isSample: false, firstName: 'Priya', lastName: 'Nair', fullName: 'Priya Nair', businessName: 'Nair Dental', website: 'https://nairdental.example', domain: 'nairdental.example', logoUrl: '/icon-512.png', websiteShotUrl: '/landing-previews/app-window.jpg', presenterUrl: '/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg', photoUrls: ['/landing-previews/app-window.jpg'] };
  const all = P.TEMPLATES || P.listTemplates?.() || []; let stills = 0, gifs = 0, gifTries = 0, bytes = 0, bad = 0; const failures = []; const deps = await M.browserDeps();
  for (const [i, tpl] of all.entries()) {
    try {
      const comp = P.compileThumbnail(tpl, data, { width: 1280, height: 720, measure, assetSizes: sizes });
      const r = await E.exportProject(comp.project, srcs, { format: 'image/jpeg', maxBytes: 150000, width: 600 }); stills++; bytes += r.blob.size;
      if (i < 3) { gifTries++; const g = await M.exportGif(comp, srcs, deps, {}); if (g && g.gif && g.gif.size && g.frames > 1 && g.still && g.still.size) { gifs++; bytes += g.gif.size + g.still.size; } else failures.push({ template: tpl.id ?? i, message: 'GIF came back empty, single-frame or without a still' }); }
    } catch (e) { bad++; failures.push({ template: tpl.id ?? i, message: String((e && e.message) || e) }); }
  }
  return { templates: all.length, stills, gifs, gifTries, bad, bytes, failures };
}, { base });
marking = false;
await b.close();
const local = (u) => { if (/^(data|blob):/.test(u)) return true; try { return new URL(u).origin === origin; } catch { return false; } };
const during = reqs.filter((r) => r.during); const remote = during.filter((r) => !local(r.url));
const suspicious = during.filter((r) => /\/functions\/|\/api\/|\/rest\/v1|\/storage\/|openai|anthropic|replicate|fal\.|elevenlabs|stability|beam\.cloud|supabase/i.test(r.url) || (r.method !== 'GET' && !r.url.startsWith('blob:') && !r.url.startsWith('data:')));
const report = { ...res, requestsDuringWork: during.length, nonLocalRequests: remote.map((r) => r.url), suspicious: suspicious.map((r) => `${r.method} ${r.url}`), pageErrors: errors };
fs.writeFileSync(`${OUT}/credits.json`, JSON.stringify(report, null, 1)); console.log(JSON.stringify(report, null, 1));
const ok = res.templates >= 30 && res.bad === 0 && res.stills === res.templates && res.gifs === res.gifTries && res.gifTries > 0 && remote.length === 0 && suspicious.length === 0 && errors.length === 0;
console.log(ok ? 'PASS: no hosted or AI calls' : 'FAIL'); process.exit(ok ? 0 : 1);
