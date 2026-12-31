/* global localStorage, process, console, window, document */
// The email snippet for personalized videos, in a REAL browser: the engine draws each contact's thumbnail, the snippet is built
// for it, loaded as an email body, and CLICKED. Checks that the picture loads, that the click opens that contact's own landing
// page (not someone else's), that hostile names are escaped and cannot run script, and that unsafe URLs are refused.
//   node tests/e2e/thumbnail-demo/email.mjs --out /some/dir     (PLAYWRIGHT_MODULE must point at playwright)
import fs from 'node:fs'; import crypto from 'node:crypto'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './email-out'); const URL_ = arg('url', 'http://localhost:3100'); fs.mkdirSync(OUT, { recursive: true });
const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {})); const ctx = await b.newContext({ viewport: { width: 760, height: 900 } });
// A first visit starts the product tour, whose overlay sits on top of the page and would swallow the click this test makes; the other tests switch it off the same way.
await ctx.addInitScript(() => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } });
const page = await ctx.newPage();
await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
const base = 'src/features/personalization/components/social-publishing/thumbnail/designer';
const HOSTILE = 'Zoe "><script>window.__pwned=1</script> & <b>Co</b>';
const people = [{ first: 'Priya', biz: 'Nair Dental', tpl: 'website-spotlight' }, { first: 'Marcus', biz: 'Webb & Sons Plumbing', tpl: 'personal-greeting' }, { first: HOSTILE, biz: "O'Neil's <Bakery>", tpl: 'follow-up' }];
const made = await page.evaluate(async ({ base, people }) => {
  const P = await import(`/${base}/personalized/index.ts`); const A = await import(`/${base}/designerAssets.ts`); const E = await import(`/${base}/exportImage.ts`);
  await P.ensureTemplateFonts(); const u = { logo: '/icon-512.png', shot: '/landing-previews/app-window.jpg', pres: '/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg' };
  const imgs = {}, sizes = {}; for (const v of Object.values(u)) { const im = await A.loadImage(v); imgs[v] = im; const s = A.naturalSize(im); sizes[v] = { w: s.w, h: s.h }; }
  const m = A.makeMeasure(); const out = [];
  for (const p of people) {
    const d = { ...P.SAMPLE_DATA, isSample: false, firstName: p.first, fullName: p.first, businessName: p.biz, domain: 'example.test', website: 'https://example.test', logoUrl: u.logo, screenshotUrl: u.shot, presenterUrl: u.pres, durationSeconds: 60 };
    const c = P.compileThumbnail(P.getTemplate(p.tpl), d, { width: 1280, height: 720, measure: m, assetSizes: sizes });
    const jpg = await E.exportProject(c.project, imgs, { format: 'image/jpeg', maxBytes: 150000, width: 600 }); const png = await E.exportProject(c.project, imgs, { format: 'image/png', maxBytes: null, width: 600 });
    out.push({ jpg: jpg.dataUrl.split(',')[1], png: png.dataUrl.split(',')[1] });
  }
  return out;
}, { base, people });
// Opaque ids (never the contact's name) in the URLs, as the real flow does.
const tokens = people.map(() => crypto.randomBytes(9).toString('base64url'));
for (const [i, t] of tokens.entries()) {
  await ctx.route(`https://thumbs.test/${t}.jpg`, (r) => r.fulfill({ contentType: 'image/jpeg', body: Buffer.from(made[i].jpg, 'base64') }));
  await ctx.route(`https://thumbs.test/${t}.png`, (r) => r.fulfill({ contentType: 'image/png', body: Buffer.from(made[i].png, 'base64') }));
  await ctx.route(`https://go.smartvid.test/v/${t}`, (r) => r.fulfill({ contentType: 'text/html', body: `<h1 id="landing">landing:${t}</h1>` }));
}
const snips = await page.evaluate(async ({ base, people, tokens }) => {
  const P = await import(`/${base}/personalized/index.ts`);
  return people.map((p, i) => ({ snip: P.buildEmailSnippet({ videoUrl: `https://go.smartvid.test/v/${tokens[i]}`, thumbnailUrl: `https://thumbs.test/${tokens[i]}.jpg`, fallbackUrl: `https://thumbs.test/${tokens[i]}.png`, alt: P.thumbnailAlt(p.first, p.biz), width: 600 }) }));
}, { base, people, tokens });
const results = { contacts: [], refused: {} };
for (const [i, p] of people.entries()) {
  const s = snips[i].snip; if (!s) { results.contacts.push({ i, built: false }); continue; }
  fs.writeFileSync(`${OUT}/email-${i}.html`, s.html); fs.writeFileSync(`${OUT}/email-${i}.txt`, s.text);
  await page.setContent(`<body style="margin:20px;font-family:sans-serif;background:#fff">${s.html}<p style="color:#555;font-size:13px">${'Plain-text version: ' + s.text.replace(/</g, '&lt;')}</p></body>`);
  const loaded = await page.waitForFunction(() => { const im = document.querySelector('a img'); return im && im.complete && im.naturalWidth > 0; }, null, { timeout: 8000 }).then(() => true, () => false);
  const info = await page.evaluate(() => { const a = document.querySelector('a'); const im = a.querySelector('img'); return { href: a.getAttribute('href'), alt: im.getAttribute('alt'), w: im.naturalWidth, h: im.naturalHeight, scripts: document.querySelectorAll('script').length, pwned: window.__pwned === 1, style: im.getAttribute('style') } });
  if (i === 0) await page.screenshot({ path: `${OUT}/email-preview.png`, clip: { x: 0, y: 0, width: 700, height: 460 } });
  // the link opens in a new tab (target=_blank rel=noopener): follow it
  const [tab] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }), page.click('a img')]);
  await tab.waitForSelector('#landing', { timeout: 8000 });
  const landing = await tab.textContent('#landing'); const tabUrl = tab.url(); await tab.close();
  results.contacts.push({ i, built: true, imageLoaded: loaded, size: `${info.w}x${info.h}`, hrefIsOwnLanding: info.href === `https://go.smartvid.test/v/${tokens[i]}`, landingShows: landing, expected: `landing:${tokens[i]}`, clickOpenedOwnPage: landing === `landing:${tokens[i]}` && tabUrl === `https://go.smartvid.test/v/${tokens[i]}`, altEqualsText: info.alt === `Play your personalized video, made for ${p.first} at ${p.biz}`, altIsEscapedInSource: !s.html.includes('<script') && !s.html.includes('<b>Co'), scriptsInBody: info.scripts, scriptRan: info.pwned, hasFallbackLink: s.text.includes(`/v/${tokens[i]}`), nameInUrl: /nair|webb|priya|marcus|zoe/i.test(info.href), styleOk: /display:\s*block/.test(info.style || '') && /max-width:\s*600px/.test(info.style || '') });
}
results.refused = await page.evaluate(async ({ base }) => {
  const P = await import(`/${base}/personalized/index.ts`); const ok = 'https://thumbs.test/a.jpg';
  const tryit = (v, t) => P.buildEmailSnippet({ videoUrl: v, thumbnailUrl: t, alt: 'x', width: 600 }) === null;
  return { httpVideo: tryit('http://x.test/v', ok), jsVideo: tryit('javascript:alert(1)', ok), relativeVideo: tryit('/v/abc', ok), dataImage: tryit('https://x.test/v', 'data:image/png;base64,AAAA'), httpImage: tryit('https://x.test/v', 'http://x.test/a.jpg'), goodOne: P.buildEmailSnippet({ videoUrl: 'https://x.test/v', thumbnailUrl: ok, alt: 'x', width: 600 }) !== null };
}, { base });
fs.writeFileSync(`${OUT}/email-report.json`, JSON.stringify(results, null, 1)); console.log(JSON.stringify(results)); await b.close();
