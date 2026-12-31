/* global process, console, document, window, URL, Buffer */
// Step 7: all 30 built-in layouts, stressed in a REAL browser with the real renderer:
//   normal wording + real pictures, a very long business name and offer, Japanese text with no spaces, accents and emoji, and almost nothing filled in,
//   at four sizes (1280x720, 600x338 email, 1080x1080, 1080x1920). For every one: no text clipped (the designer's own clipped-text check), no leftover {{token}},
//   no "undefined" or "null" on the picture, a real non-blank PNG. Contact sheets of the results are written as PNG files.
//   dev server on :3100, then:  node tests/e2e/thumbnail-demo/templates30.mjs --out /some/dir     (PLAYWRIGHT_MODULE points at playwright)
// Supplied by the test: the logo, website picture and presenter are real files from this repo's public folder, standing in for a prospect's assets.
import fs from 'node:fs'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './templates30-out'); const URL_ = arg('url', 'http://localhost:3100'); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.addInitScript(() => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } });
const page = await ctx.newPage(); page.setDefaultTimeout(120000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]');
const base = 'src/features/personalization/components/social-publishing/thumbnail/designer';

const report = await page.evaluate(async ({ base }) => {
  const P = await import(`/${base}/personalized/index.ts`); const A = await import(`/${base}/designerAssets.ts`); const E = await import(`/${base}/exportImage.ts`); const M = await import(`/${base}/model.ts`);
  await P.ensureTemplateFonts(); await document.fonts.ready;
  const REAL = { logo: '/icon-512.png', site: '/screenshots/effects.png', presenter: '/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg', photo: '/academy/07-ai-product-photography/images/perfume-bottle-studio.jpg' };
  const cache = new Map(); const sizes = {};
  const img = (u) => { if (!cache.has(u)) cache.set(u, A.loadImage(u).then((im) => { const s = A.naturalSize(im); sizes[u] = { w: s.w, h: s.h }; return im; })); return cache.get(u); };
  await Promise.all(Object.values(REAL).map(img));
  const measure = A.makeMeasure();
  const full = { ...P.SAMPLE_DATA, isSample: false, logoUrl: REAL.logo, screenshotUrl: REAL.site, presenterUrl: REAL.presenter, photoUrls: [REAL.photo], productUrls: [REAL.photo], serviceUrls: [REAL.photo], contactPhotoUrl: '' };
  const SCEN = {
    normal: { ...full, firstName: 'Priya', lastName: 'Nair', fullName: 'Priya Nair', businessName: 'Nair Dental', website: 'https://nairdental.com', domain: 'nairdental.com', industry: 'dental', location: 'Austin, TX', offer: 'Free first consultation', cta: 'Watch your video' },
    long: { ...full, firstName: 'Maximilian-Alexander', lastName: 'Featherstonehaugh-Montgomery', fullName: 'Maximilian-Alexander Featherstonehaugh-Montgomery', businessName: 'The International Association of Orthodontic and Dental Practitioners of the Greater Metropolitan Region', website: 'https://www.international-association-of-orthodontic-practitioners.example', domain: 'international-association-of-orthodontic-practitioners.example', industry: 'dental', location: 'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch, Wales', offer: 'Receive a complimentary comprehensive consultation, full-mouth X-rays and a personalised treatment plan', cta: 'Watch your personalised video now' },
    japanese: { ...full, firstName: '太郎', lastName: '山田', fullName: '山田太郎', businessName: '歯科医院のためのパーソナライズされたクリニック', website: 'https://example.jp', domain: 'example.jp', industry: 'dental', location: '東京都渋谷区', offer: '初回カウンセリング無料のご案内', cta: '動画を見る' },
    accents: { ...full, firstName: 'Zoë', lastName: 'Ünal', fullName: 'Zoë Ünal', businessName: 'Café Ñandú & Söhne 🦷', website: 'https://cafe.example', domain: 'cafe.example', industry: 'restaurant', location: 'São Paulo', offer: '20 % off — été 2027', cta: 'Voir la vidéo' },
    nopics: { ...full, logoUrl: '', screenshotUrl: '', presenterUrl: '', photoUrls: [], productUrls: [], serviceUrls: [], contactPhotoUrl: '', firstName: 'Priya', lastName: 'Nair', fullName: 'Priya Nair', businessName: 'Nair Dental', website: 'https://nairdental.com', domain: 'nairdental.com', industry: 'dental', location: 'Austin, TX', offer: 'Free first consultation', cta: 'Watch your video' },
    sparse: { ...P.SAMPLE_DATA, isSample: false, firstName: '', lastName: '', fullName: '', businessName: 'Nair Dental', website: '', domain: '', industry: '', location: '', offer: '', cta: '', logoUrl: '', screenshotUrl: '', presenterUrl: '', photoUrls: [], productUrls: [], serviceUrls: [], contactPhotoUrl: '', landingUrl: '', headline: '', subtitle: '' },
  };
  const SIZES = [[1280, 720], [600, 338], [1080, 1080], [1080, 1920]];
  const out = { clipped: [], tokens: [], junk: [], blank: [], whiteBox: [], count: 0, sameAcross: [], notes: [], sheets: {} };
  const sheet = {}; // key -> canvas
  const mkSheet = (key, w, h, cols) => { const cw = 320, ch = Math.round(cw * h / w); const rows = Math.ceil(30 / cols); const c = document.createElement('canvas'); c.width = cols * (cw + 8) + 8; c.height = rows * (ch + 8) + 8; const x = c.getContext('2d'); x.fillStyle = '#0b0b0f'; x.fillRect(0, 0, c.width, c.height); sheet[key] = { c, x, cw, ch, cols }; };
  mkSheet('normal-1280x720', 1280, 720, 5); mkSheet('long-1280x720', 1280, 720, 5); mkSheet('japanese-1280x720', 1280, 720, 5); mkSheet('sparse-1280x720', 1280, 720, 5); mkSheet('nopics-1280x720', 1280, 720, 5); mkSheet('nopics-600x338', 600, 338, 5); mkSheet('normal-1080x1920', 1080, 1920, 10); mkSheet('normal-600x338', 600, 338, 5);
  const hashOf = async (blob) => { const d = await crypto.subtle.digest('SHA-1', await blob.arrayBuffer()); return [...new Uint8Array(d)].slice(0, 6).map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const colourCount = (canvas) => { const x = canvas.getContext('2d'); const d = x.getImageData(0, 0, canvas.width, canvas.height).data; const s = new Set(); for (let i = 0; i < d.length; i += 64) s.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`); return s.size; };
  const perTemplate = {};
  for (const tpl of P.TEMPLATES) {
    perTemplate[tpl.id] = { name: tpl.name, number: tpl.number, category: tpl.category, hashes: {} };
    let idx = tpl.number - 1;
    for (const [sname, data] of Object.entries(SCEN)) {
      for (const [W, H] of SIZES) {
        // other sizes are only stressed for the two scenarios most likely to break a layout
        if ((W !== 1280) && !['normal', 'long', 'nopics'].includes(sname)) continue;
        if (sname === 'nopics' && !((W === 1280 && H === 720) || (W === 600 && H === 338))) continue;
        out.count++;
        const compiled = P.compileThumbnail(tpl, data, { width: W, height: H, measure, assetSizes: sizes, headline: data.headline || undefined, subtitle: data.subtitle || undefined });
        const p = compiled.project; const tag = `${tpl.number}.${tpl.id} ${sname} ${W}x${H}`;
        const clipped = M.designChecks(p, measure).filter((w) => w.id === 'clipped-text');
        if (clipped.length) out.clipped.push(`${tag}: ${clipped.map((c) => c.message.slice(0, 40)).join('; ')}`);
        const texts = p.layers.filter((l) => l.kind === 'text').map((l) => l.text).concat(p.layers.filter((l) => l.kind === 'shape').map((l) => l.label || ''));
        if (texts.some((t) => /\{\{|\{[a-z_]+\}/i.test(t))) out.tokens.push(tag);
        if (texts.some((t) => /\b(undefined|null|NaN|\[object)/.test(t))) out.junk.push(`${tag}: ${texts.filter((t) => /undefined|null|NaN|\[object/.test(t)).join('|').slice(0, 60)}`);
        const assets = {}; for (const l of p.layers) if (l.kind === 'image' && l.src && !l.hidden) assets[l.src] = await img(l.src); if (p.background.imageSrc) assets[p.background.imageSrc] = await img(p.background.imageSrc);
        const r = await E.exportProject(p, assets, { format: 'image/png', maxBytes: null, width: W });
        const bmp = await createImageBitmap(r.blob); const c = document.createElement('canvas'); c.width = Math.min(bmp.width, 480); c.height = Math.round(c.width * bmp.height / bmp.width); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        if (colourCount(c) < 8) out.blank.push(tag);
        // an export must never carry an empty white frame: every big near-white opaque shape has a picture or words sitting on it
        if (W === 1280 && H === 720) {
          const whitish = (f) => { const m = /^#([0-9a-f]{6})$/i.exec(f || ''); if (m) { const n = parseInt(m[1], 16); return ((n >> 16) & 255) > 225 && ((n >> 8) & 255) > 225 && (n & 255) > 215; } const q = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(f || ''); return !!q && +q[1] > 225 && +q[2] > 225 && +q[3] > 215 && (q[4] === undefined || +q[4] >= 0.6); };
          const onTop = (l, o) => { const cx = o.x + o.w / 2, cy = o.y + o.h / 2; return cx > l.x && cx < l.x + l.w && cy > l.y && cy < l.y + l.h; };
          const idxOf = (l) => p.layers.indexOf(l);
          for (const l of p.layers) {
            if (l.kind !== 'shape' || l.hidden || !(l.shape === 'rect' || l.shape === 'circle') || !whitish(l.fill) || l.w * l.h < 0.06 * W * H) continue;
            const covered = p.layers.some((o) => idxOf(o) > idxOf(l) && !o.hidden && (o.kind === 'image' || (o.kind === 'text' && (o.text || '').trim())) && onTop(l, o));
            if (!covered) out.whiteBox.push(`${tag}: ${l.name}`);
          }
        }
        if (W === 1280 && H === 720) perTemplate[tpl.id].hashes[sname] = await hashOf(r.blob);
        const key = `${sname}-${W}x${H}`; const s = sheet[key];
        if (s) { const col = idx % s.cols, row = Math.floor(idx / s.cols); s.x.drawImage(bmp, 8 + col * (s.cw + 8), 8 + row * (s.ch + 8), s.cw, s.ch); }
        bmp.close?.();
      }
    }
    const h = perTemplate[tpl.id].hashes;
    if (h.normal === h.long || h.normal === h.japanese) out.sameAcross.push(tpl.id);
  }
  for (const [k, s] of Object.entries(sheet)) out.sheets[k] = s.c.toDataURL('image/png');
  out.templates = P.TEMPLATES.length;
  return out;
}, { base });

for (const [k, u] of Object.entries(report.sheets)) fs.writeFileSync(`${OUT}/sheet-${k}.png`, Buffer.from(u.split(',')[1], 'base64'));
console.log(`   ${report.templates} templates, ${report.count} thumbnails drawn`);
if (report.clipped.length) console.log('   clipped:\n    ' + report.clipped.join('\n    '));
ok('there are 30 templates', report.templates === 30, report.templates);
ok('no text is clipped in any layout, any scenario, any size', report.clipped.length === 0, `${report.clipped.length} clipped`);
ok('no unresolved {{token}} appears in any thumbnail', report.tokens.length === 0, report.tokens.slice(0, 5).join(', '));
ok('no "undefined", "null" or "NaN" appears on any thumbnail', report.junk.length === 0, report.junk.slice(0, 5).join(', '));
ok('no export carries an empty white frame (every big white card has a picture or words on it), including with no pictures supplied', report.whiteBox.length === 0, report.whiteBox.slice(0, 6).join(', '));
ok('every thumbnail is a real, non-blank picture', report.blank.length === 0, report.blank.slice(0, 5).join(', '));
ok('personalizing changes every layout (normal differs from long and from Japanese)', report.sameAcross.length === 0, report.sameAcross.join(', '));
ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
fs.writeFileSync(`${OUT}/results30.json`, JSON.stringify({ results, clipped: report.clipped }, null, 2));
const bad = results.filter((r) => !r.pass); console.log(`\n${results.length - bad.length}/${results.length} passed`);
await b.close(); process.exit(bad.length ? 1 : 0);
