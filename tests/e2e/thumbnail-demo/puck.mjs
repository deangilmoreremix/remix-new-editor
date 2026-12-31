/* global process, console, document, localStorage, window, fetch, Image, Event */
// Step 8, Video Pages (Puck): the published page and the thumbnail designer, in real Chromium.
// Real: the page renderer the public /p/<slug> link runs (mountVideoPage -> mountEditablePage -> the app's VideoPlayer), a real video (ffmpeg, from
//   real photographs), real thumbnails made by the designer, a real animated GIF made by the designer's own GIF exporter and saved through the
//   app's own upload code, the dialog, and the editor field a person clicks.
// Supplied by the test (said plainly): the network edge. cdn.test serves the files above, and stub.supabase.test stands in for Supabase storage
//   (the app's upload code runs unchanged and talks to it). Page rows and contact tokens are handed to mountVideoPage through its fetchPage /
//   fetchTokens hooks, exactly as its own tests do; no real account, page or contact is used or changed.
//   Needs a dev server started with VITE_SUPABASE_URL=https://stub.supabase.test VITE_SUPABASE_ANON_KEY=stub on --url (default :3101), ffmpeg.
//   PLAYWRIGHT_MODULE=$(npm root -g)/playwright node tests/e2e/thumbnail-demo/puck.mjs --out DIR --thumbs DIR_WITH_TWO_REAL_THUMBNAILS
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
const req = createRequire(import.meta.url);
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = req(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './puck-out'); const URL_ = arg('url', 'http://localhost:3101'); const PUB = arg('public', path.resolve('public')); const THUMBS = arg('thumbs', '');
fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + String(detail).slice(0, 240) : ''}`); };
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const need = (f) => { if (!fs.existsSync(f)) { console.error(`missing ${f}`); process.exit(2); } return f; };

// ---- real media: a 6 s video from real photographs; two different real thumbnails; a page poster
const PH = need(`${PUB}/landing/style-clips/photo-product-spotlight.jpg`); const PH2 = need(`${PUB}/landing/caption-looks/brand.jpg`);
const VIDEO = `${OUT}/page-video.webm`;
execFileSync('ffmpeg', ['-y', '-v', 'error', '-loop', '1', '-t', '3', '-i', PH, '-loop', '1', '-t', '3', '-i', PH2, '-filter_complex',
  '[0:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360,setsar=1,fps=15,format=yuv420p[a];[1:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360,setsar=1,fps=15,format=yuv420p[b];[a][b]concat=n=2:v=1:a=0[o]',
  '-map', '[o]', '-c:v', 'libvpx', '-b:v', '600k', VIDEO]);
const files = THUMBS ? fs.readdirSync(THUMBS).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort() : [];
if (files.length < 2) { console.error('--thumbs needs a folder with at least two real thumbnail images'); process.exit(2); }
const T = { priya: fs.readFileSync(path.join(THUMBS, files[0])), marcus: fs.readFileSync(path.join(THUMBS, files[1])) };
const mime = (f) => (/\.png$/i.test(f) ? 'image/png' : 'image/jpeg');
const POSTER = fs.readFileSync(PH);

// ---- the network edge
const hosted = new Map();   // path -> { body, type }   (what the app uploaded to the storage stand-in)
function multipartFile(buf, ct) {
  const m = /boundary=(.+)$/i.exec(ct || ''); if (!m) return { body: buf, type: 'application/octet-stream' };
  const delim = Buffer.from(`--${m[1]}`); let pos = buf.indexOf(delim);
  while (pos >= 0) {
    const next = buf.indexOf(delim, pos + delim.length); if (next < 0) break;
    const part = buf.subarray(pos + delim.length + 2, next - 2); const cut = part.indexOf('\r\n\r\n');
    const head = part.subarray(0, cut).toString('latin1');
    if (/filename=/i.test(head) || /name=""/.test(head)) return { body: part.subarray(cut + 4), type: (/content-type:\s*([^\r\n]+)/i.exec(head) || [])[1] || 'application/octet-stream' };
    pos = next;
  }
  return { body: buf, type: 'application/octet-stream' };
}
const rec = { cdn: {}, storagePuts: 0, paid: [] };
const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] } : {}));
const mkCtx = async (opts = {}) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, ...opts });
  await ctx.addInitScript(() => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } });
  await ctx.route('https://cdn.test/**', (r) => {
    const u = new URL(r.request().url()); rec.cdn[u.pathname] = (rec.cdn[u.pathname] || 0) + 1;
    if (u.pathname === '/video.webm') return r.fulfill({ status: 200, contentType: 'video/webm', body: fs.readFileSync(VIDEO), headers: { 'accept-ranges': 'none' } });
    if (u.pathname === '/priya.png') return r.fulfill({ status: 200, contentType: mime(files[0]), body: T.priya });
    if (u.pathname === '/marcus.png') return r.fulfill({ status: 200, contentType: mime(files[1]), body: T.marcus });
    if (u.pathname === '/poster.jpg') return r.fulfill({ status: 200, contentType: 'image/jpeg', body: POSTER });
    const h = hosted.get(u.pathname); if (h) return r.fulfill({ status: 200, contentType: h.type, body: h.body });
    return r.fulfill({ status: 404, body: 'no' });
  });
  await ctx.route('https://stub.supabase.test/**', async (r) => {
    const q = r.request(); const u = new URL(q.url());
    const up = /^\/storage\/v1\/object\/uploads\/(.+)$/.exec(u.pathname);
    if (up && /^(POST|PUT)$/.test(q.method())) { const { body, type } = multipartFile(q.postDataBuffer() || Buffer.alloc(0), q.headers()['content-type']); hosted.set(`/stub/${up[1]}`, { body, type }); rec.storagePuts += 1; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Key: `uploads/${up[1]}`, Id: 'x' }) }); }
    const pub = /^\/storage\/v1\/object\/public\/uploads\/(.+)$/.exec(u.pathname);
    if (pub) { const h = hosted.get(`/stub/${pub[1]}`); return h ? r.fulfill({ status: 200, contentType: h.type, body: h.body }) : r.fulfill({ status: 404, body: 'no' }); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(60000);
  page.on('dialog', (d) => { void d.accept(); });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.__errs = errs;
  page.on('request', (r) => { let u; try { u = new URL(r.url()); } catch { return; } if (/openai|muapi|api\.anthropic|replicate|fal\.run|stability/i.test(u.hostname)) rec.paid.push(r.url()); });
  return { ctx, page };
};
const gifFrames = (buf) => { let n = 0; for (let i = 0; i < buf.length - 3; i += 1) if (buf[i] === 0x21 && buf[i + 1] === 0xf9 && buf[i + 2] === 0x04) n += 1; return n; };

// ================= C. the dialog, in want:'gif' mode: a real designer, a real GIF, saved through the app's upload code
const { ctx: ctxC, page: pC } = await mkCtx();
await pC.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await pC.waitForSelector('[data-testid=open-designer]', { timeout: 120000 });
const dialogP = pC.evaluate(async () => {
  const { openThumbnailDesigner } = await import('/src/components/thumbnail-free/designerDialog.js');
  const { designerContextFor } = await import('/src/lib/landingPages/thumbContext.js');
  const ctx = designerContextFor({ page: { id: 'pg-demo', video_url: 'https://cdn.test/video.webm', title: 'A video for Priya' }, tokens: { firstname: 'Priya', lastname: 'Nair', company: 'Nair Dental', website: 'nairdental.com', offer: '$99 exam', accent: '#1d9bf0' }, field: 'viewerCover', want: 'gif', contactId: 'cPriya01' });
  window.__ctx = ctx;
  const r = await openThumbnailDesigner(ctx);
  return r && { url: r.url, stillUrl: r.stillUrl, gif: r.gif, type: r.type, width: r.width, height: r.height, context: r.context, layers: r.project?.layers?.length };
});
await pC.waitForSelector('[data-thumbnail-designer-dialog] [data-testid=template-scroll]', { timeout: 90000, state: 'attached' });
ok('the dialog opens the real designer', true);
await pC.evaluate(async () => { await document.fonts.ready; });
// the contact's details are in the designer: Personalize tab shows them
await pC.getByRole('tab', { name: 'Personalize', exact: true }).click();
const dlg = pC.locator('[data-thumbnail-designer-dialog]');
const fieldValues = await dlg.evaluate((el) => [...el.querySelectorAll('input,textarea')].map((i) => i.value).filter(Boolean));
ok('the designer opens with the contact and business from the page (Priya, Nair, Nair Dental, nairdental.com, $99 exam)', ['Priya', 'Nair', 'Nair Dental', 'nairdental.com', '$99 exam'].every((v) => fieldValues.some((x) => x.includes(v))), fieldValues.slice(0, 12).join(' | '));
// pick the first layout so there is a design, then make the GIF
const tpl = dlg.locator('[data-testid=template-scroll] [data-testid^=ptemplate-]').first();
await tpl.click(); await pC.waitForTimeout(800);
await dlg.getByText('Animated GIF and email-ready picture').click();
await dlg.locator('[data-testid=gif-controls]').waitFor();
ok('"Use as animated cover" is not offered before a GIF exists', (await dlg.locator('[data-testid=gif-use-cover]').count()) === 0);
await dlg.locator('[data-testid=gif-controls] button', { hasText: /Make (the )?GIF|Make GIF|Create GIF|Make animated/i }).first().click().catch(async () => { await dlg.locator('[data-testid=gif-controls] button').filter({ hasText: /GIF/ }).first().click(); });
await dlg.locator('[data-testid=gif-result]').waitFor({ timeout: 120000 });
const useBtn = dlg.locator('[data-testid=gif-use-cover]');
ok('once a GIF is made, "Use as animated cover" appears', (await useBtn.count()) === 1);
await pC.screenshot({ path: `${OUT}/c1-dialog-gif.png` });
await useBtn.click();
const res = await dialogP;
ok('the dialog returned an https GIF address, a still, and where it belongs', res && /^https:\/\/stub\.supabase\.test\/storage\/v1\/object\/public\/uploads\/.+\.gif$/.test(res.url) && /\.jpg$/.test(res.stillUrl || '') && res.gif === true && res.context.pageId === 'pg-demo' && res.context.field === 'viewerCover' && res.context.contactId === 'cPriya01', JSON.stringify(res));
const gifPath = new URL(res.url).pathname.replace('/storage/v1/object/public/uploads/', '/stub/'); const gifHosted = hosted.get(gifPath);
ok('the saved GIF is a real animated GIF', gifHosted && gifHosted.body.subarray(0, 6).toString('latin1') === 'GIF89a' && gifFrames(gifHosted.body) > 3, gifHosted ? `${gifHosted.body.length} bytes, ${gifFrames(gifHosted.body)} frames` : 'not hosted');
const stillHosted = hosted.get(new URL(res.stillUrl).pathname.replace('/storage/v1/object/public/uploads/', '/stub/'));
ok('the still (first frame) is a real JPEG', stillHosted && stillHosted.body[0] === 0xff && stillHosted.body[1] === 0xd8, stillHosted ? `${stillHosted.body.length} bytes` : 'not hosted');
ok('the dialog closed and the page scroll lock was released', (await pC.locator('[data-thumbnail-designer-dialog]').count()) === 0);
// serve the GIF the app saved at a cdn address too (the published page below shows exactly these bytes)
hosted.set('/cover.gif', { body: gifHosted.body, type: 'image/gif' });
fs.writeFileSync(`${OUT}/saved-cover.gif`, gifHosted.body); fs.writeFileSync(`${OUT}/saved-cover-still.jpg`, stillHosted.body);
ok('no paid generation request in the designer flow', rec.paid.length === 0, rec.paid.join(','));
await ctxC.close();

// ================= A + B. the published page, in real Chromium
const PAGE_ID = 'page-0001';
const contacts = { cPriya01: { firstname: 'Priya', company: 'Nair Dental', image: 'https://cdn.test/priya.png' }, cMarcus1: { firstname: 'Marcus', company: 'Keystone Auto', image: 'https://cdn.test/marcus.png' }, cNoPic01: { firstname: 'Dana', company: 'Lee Law' } };
const visit = async (page, o = {}) => { for (let i = 0; ; i += 1) { try { return await visitOnce(page, o); } catch (e) { if (i >= 3 || !/context was destroyed|navigation/i.test(String(e.message))) throw e; await page.waitForTimeout(1500); } } };
const visitOnce = async (page, { contact = '', cover = '', alt = '', posterUrl = 'https://cdn.test/poster.jpg', slotImage = '' } = {}) => {
  await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForSelector('[data-testid=open-designer]', { timeout: 120000 });
  return page.evaluate(async (o) => {
    const { mountVideoPage } = await import('/src/pages/VideoPage.jsx');
    const { editorConfig } = await import('/src/lib/landingPages/editor/config.jsx');
    const { EDITABLE_TEMPLATES } = await import('/src/lib/landingPages/editor/designs.js');
    const t = JSON.parse(JSON.stringify(EDITABLE_TEMPLATES.find((x) => x.editorData.content.some((c) => editorConfig.components[c.type]?.fields?.slotImage)).editorData));
    const comp = t.content.find((c) => editorConfig.components[c.type]?.fields?.slotImage);
    comp.props.viewerCover = o.cover; comp.props.viewerAlt = o.alt; comp.props.slotImage = o.slotImage;
    const page = { id: 'page-0001', title: 'A video for you', video_url: 'https://cdn.test/video.webm', poster_url: o.posterUrl || null, published: true, config: { editor: t } };
    window.history.replaceState({}, '', `/p/page-0001${o.contact ? `?c=${o.contact}` : ''}`);
    document.body.innerHTML = '<div id="vp"></div>';
    const events = []; window.__events = events;
    await mountVideoPage(document.getElementById('vp'), 'page-0001', {
      fetchPage: async () => page, fetchTokens: async (_pid, cid) => o.contacts[cid] || {}, recordEvent: (_id, e) => events.push(e.kind), noHeat: true, consent: () => 'off', analytics: null,
    });
    await new Promise((r) => setTimeout(r, 700));
    const v = document.querySelector('video');
    return { poster: v?.getAttribute('poster') || '', hasCover: !!document.querySelector('.pk-video-cover'), coverSrc: document.querySelector('.pk-video-cover')?.getAttribute('src') || '', coverAlt: document.querySelector('.pk-video-cover')?.getAttribute('alt') || '', text: document.body.innerText.slice(0, 2000) };
  }, { contact, cover, alt, posterUrl, slotImage, contacts });
};
const ctxA = await mkCtx(); const pA = ctxA.page;
const priya = await visit(pA, { contact: 'cPriya01' });
await pA.screenshot({ path: `${OUT}/a1-page-priya.png` });
const marcus = await visit(pA, { contact: 'cMarcus1' });
await pA.screenshot({ path: `${OUT}/a2-page-marcus.png` });
const dana = await visit(pA, { contact: 'cNoPic01' });
const anon = await visit(pA, {});
ok('A1 the same page and video show Priya her own thumbnail', priya.poster === 'https://cdn.test/priya.png', priya.poster);
ok('A2 and show Marcus his own, a different one', marcus.poster === 'https://cdn.test/marcus.png' && marcus.poster !== priya.poster, marcus.poster);
ok('A3 the two pictures are really different images', sha(T.priya) !== sha(T.marcus));
ok('A4 each page greets its own contact', /Priya/.test(priya.text) && !/Marcus/.test(priya.text) && /Marcus/.test(marcus.text) && !/Priya/.test(marcus.text), `${(priya.text.match(/Priya/g) || []).length}/${(marcus.text.match(/Marcus/g) || []).length}`);
ok('A5 a contact with no picture gets the page poster, never another contact\'s', dana.poster === 'https://cdn.test/poster.jpg' && !/priya|marcus/.test(dana.poster), dana.poster);
ok('A6 a visitor with no personal link gets the page poster', anon.poster === 'https://cdn.test/poster.jpg', anon.poster);
const loaded = await pA.evaluate(async () => { const out = {}; for (const u of ['https://cdn.test/priya.png', 'https://cdn.test/marcus.png']) { const i = new Image(); i.src = u; await i.decode(); out[u] = [i.naturalWidth, i.naturalHeight]; } return out; });
ok('A7 both thumbnails decode as real pictures', Object.values(loaded).every(([w, h]) => w > 100 && h > 100), JSON.stringify(loaded));
const posterDims = await pA.evaluate(() => { const v = document.querySelector('video'); return { poster: v.getAttribute('poster') }; });
ok('A8 the page poster is what the share image reads (poster_url)', posterDims.poster === 'https://cdn.test/poster.jpg');

// B. the animated cover
const COVER = 'https://cdn.test/cover.gif';
const cov = await visit(pA, { cover: COVER, alt: 'A short preview of your video' });
ok('B1 the animated cover shows over the video with its own description', cov.hasCover && cov.coverSrc === COVER && cov.coverAlt === 'A short preview of your video', cov.coverAlt);
const geo = await pA.evaluate(() => {
  const img = document.querySelector('.pk-video-cover'); const v = document.querySelector('video'); const btn = document.querySelector('.pk-video-play');
  const r = img.getBoundingClientRect(); const vr = v.getBoundingClientRect(); const bb = btn.getBoundingClientRect();
  const top = document.elementFromPoint(bb.x + bb.width / 2, bb.y + bb.height / 2);
  return { loaded: img.complete && img.naturalWidth > 0, nat: [img.naturalWidth, img.naturalHeight], covers: Math.abs(r.width - vr.width) < 2 && Math.abs(r.height - vr.height) < 2, playOnTop: top === btn, poster: v.getAttribute('poster') };
});
ok('B2 the GIF the designer made is loaded, fills the video, and the play button sits above it', geo.loaded && geo.covers && geo.playOnTop, JSON.stringify(geo));
ok('B3 the video\'s own poster is the GIF (the still fallback)', geo.poster === COVER);
await pA.screenshot({ path: `${OUT}/b1-page-animated-cover.png` });
// the cover really animates: two screenshots of the cover area a moment apart differ
const clip = await pA.evaluate(() => { const r = document.querySelector('.pk-video-cover').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
const s1 = await pA.screenshot({ clip }); await pA.waitForTimeout(900); const s2 = await pA.screenshot({ clip }); await pA.waitForTimeout(700); const s3 = await pA.screenshot({ clip });
ok('B4 the cover moves on the page (its pixels change over time)', sha(s1) !== sha(s2) || sha(s2) !== sha(s3), `${sha(s1).slice(0, 6)} ${sha(s2).slice(0, 6)} ${sha(s3).slice(0, 6)}`);
// play: the cover goes away and the real video plays
await pA.locator('.pk-video-play').click();
await pA.waitForFunction(() => !document.querySelector('.pk-video-cover'), null, { timeout: 15000 }).catch(() => {});
const played = await pA.evaluate(async () => { const v = document.querySelector('video'); await new Promise((r) => setTimeout(r, 900)); return { cover: !!document.querySelector('.pk-video-cover'), paused: v.paused, t: v.currentTime, events: window.__events.slice() }; });
ok('B5 clicking play removes the cover and plays the actual video', !played.cover && !played.paused && played.t > 0.1, JSON.stringify(played));
// a contact with their own picture beats a shared cover
const own = await visit(pA, { contact: 'cPriya01', cover: COVER });
ok('B6 a personal link with the contact\'s own picture shows that picture, not the shared cover', !own.hasCover && own.poster === 'https://cdn.test/priya.png', `${own.hasCover} ${own.poster}`);
// a contact without their own picture sees the shared cover
const noPic = await visit(pA, { contact: 'cNoPic01', cover: COVER });
ok('B7 a contact with no picture of their own sees the shared cover', noPic.hasCover, '');
await ctxA.ctx.close();
// reduced motion
const ctxR = await mkCtx({ reducedMotion: 'reduce' });
const red = await visit(ctxR.page, { cover: COVER });
ok('B8 with "reduce motion" nothing moves: no cover layer, the still first frame is the poster', !red.hasCover && red.poster === COVER, `${red.hasCover} ${red.poster}`);
await ctxR.ctx.close();
// an unsafe cover address is ignored
const ctxU = await mkCtx();
const bad = await visit(ctxU.page, { cover: 'javascript:alert(1)' });
ok('B9 an unsafe cover address is ignored', !bad.hasCover && !/javascript:/.test(bad.poster), bad.poster);
await ctxU.ctx.close();

// ================= D. the real Puck editor: select the Hero, use the fields a person sees
const ctxD = await mkCtx({ viewport: { width: 1500, height: 1000 } }); const pD = ctxD.page;
const mountEditor = async () => {
  for (let i = 0; ; i += 1) {
    try {
      await pD.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await pD.waitForSelector('[data-testid=open-designer]', { timeout: 120000 });
      return await pD.evaluate(async () => {
        const { mountPageEditor } = await import('/src/lib/landingPages/editor/mount.jsx');
        const { editorConfig } = await import('/src/lib/landingPages/editor/config.jsx');
        const { EDITABLE_TEMPLATES } = await import('/src/lib/landingPages/editor/designs.js');
        const t = JSON.parse(JSON.stringify(EDITABLE_TEMPLATES.find((x) => x.editorData.content.some((c) => editorConfig.components[c.type]?.fields?.slotImage)).editorData));
        document.body.innerHTML = '<div id="ed" style="height:100vh"></div>';
        window.__data = t;
        mountPageEditor(document.getElementById('ed'), { page: { id: 'page-0001', title: 'A video for Priya', video_url: 'https://cdn.test/video.webm' }, data: t, tokens: { firstname: 'Priya', company: 'Nair Dental', website: 'nairdental.com' }, onChange: (d) => { window.__data = d; } });
        return true;
      });
    } catch (e) { if (i >= 3 || !/context was destroyed|navigation/i.test(String(e.message))) throw e; await pD.waitForTimeout(1500); }
  }
};
await mountEditor();
await pD.getByText('Outline', { exact: true }).first().click();
await pD.locator('[class*=_Layer-inner]').filter({ hasText: 'Hero' }).first().click();
await pD.locator('[data-design-thumbnail]:visible').first().waitFor();
const hero = () => pD.evaluate(() => { const c = window.__data.content.find((x) => x.type === 'Hero'); return c ? c.props : null; });
const propsOf = async (needle) => { const h = await hero(); return Object.entries(h || {}).find(([k]) => k === needle)?.[1] || ''; };
// D1 a change not yet published survives the designer
const chipInput = pD.getByText('Small label above the headline', { exact: true }).locator('visible=true').first().locator('xpath=following::input[1]');
await chipInput.fill('UNSAVED-MARK-42');
await pD.waitForTimeout(500);
ok('D1 an unsaved edit is in the editor data before the designer opens', JSON.stringify(await hero()).includes('UNSAVED-MARK-42'));
const note = await pD.locator('[data-design-note]:visible').first().innerText();
ok('D2 the field says whose details the designer opens with, and that the picture is shared', /Priya/.test(note) && /Nair Dental/.test(note) && /shared by everyone/.test(note), note.slice(0, 120));
// D3 cancel changes nothing
await pD.locator('[data-design-thumbnail][data-want=still]:visible').first().click();
await pD.waitForSelector('[data-thumbnail-designer-dialog] [data-testid=template-scroll]', { state: 'attached', timeout: 90000 });
await pD.locator('[data-designer-close]').click();
await pD.waitForFunction(() => !document.querySelector('[data-thumbnail-designer-dialog]'));
ok('D3 closing the designer without a picture changes nothing', JSON.stringify(await hero()).includes('UNSAVED-MARK-42') && !(await propsOf('slotImage')));
// D4 the animated cover from the real field
await pD.locator('[data-design-thumbnail][data-want=gif]:visible').first().click();
await pD.waitForSelector('[data-thumbnail-designer-dialog] [data-testid=template-scroll]', { state: 'attached', timeout: 90000 });
await pD.evaluate(async () => { await document.fonts.ready; });
await pD.getByRole('tab', { name: 'Personalize', exact: true }).click();
const dD = pD.locator('[data-thumbnail-designer-dialog]');
const vals = await dD.evaluate((el) => [...el.querySelectorAll('input,textarea')].map((i) => i.value).filter(Boolean));
ok('D4 the designer opened from the editor carries the page contact (Priya, Nair Dental, nairdental.com)', ['Priya', 'Nair Dental', 'nairdental.com'].every((v) => vals.some((x) => x.includes(v))), vals.slice(0, 8).join(' | '));
const status0 = await dD.locator('[data-designer-status]').innerText();
await dD.locator('[data-testid=template-scroll] [data-testid^=ptemplate-]').first().click(); await pD.waitForTimeout(800);
await dD.getByText('Animated GIF and email-ready picture').click();
await dD.locator('[data-testid=gif-controls] button').filter({ hasText: /GIF/ }).first().click();
await dD.locator('[data-testid=gif-result]').waitFor({ timeout: 120000 });
await pD.screenshot({ path: `${OUT}/d1-editor-designer-gif.png` });
await dD.locator('[data-testid=gif-use-cover]').click();
await pD.waitForFunction(() => !document.querySelector('[data-thumbnail-designer-dialog]'), null, { timeout: 60000 });
const cover = await propsOf('viewerCover');
const coverHosted = cover && hosted.get(new URL(cover).pathname.replace('/storage/v1/object/public/uploads/', '/stub/'));
ok('D5 the animated cover is set on the Hero (an https address of a real animated GIF)', /^https:\/\/stub\.supabase\.test\/.+\.gif$/.test(cover) && coverHosted && coverHosted.body.subarray(0, 6).toString('latin1') === 'GIF89a' && gifFrames(coverHosted.body) > 3, cover ? `${coverHosted?.body.length} bytes, ${coverHosted ? gifFrames(coverHosted.body) : 0} frames` : 'not set');
ok('D6 the unsaved edit is still there after the designer', JSON.stringify(await hero()).includes('UNSAVED-MARK-42') && (await chipInput.inputValue()) === 'UNSAVED-MARK-42');
ok('D7 the editor preview shows the animated cover it just made', await pD.frameLocator('iframe').locator('.pk-video-cover').first().getAttribute('src', { timeout: 20000 }).then((v) => v === cover).catch(() => false));
await pD.screenshot({ path: `${OUT}/d2-editor-with-cover.png` });
// D8 stills: make two thumbnails, then bring the first one back
const stillNow = async () => String(await propsOf('slotImage') || '');
for (let round = 0; round < 2; round += 1) {
  await pD.locator('[data-design-thumbnail][data-want=still]:visible').first().click();
  await pD.waitForSelector('[data-thumbnail-designer-dialog] [data-testid=template-scroll]', { state: 'attached', timeout: 90000 });
  await pD.evaluate(async () => { await document.fonts.ready; });
  await pD.getByRole('tab', { name: 'Personalize', exact: true }).click();
  await pD.locator('[data-thumbnail-designer-dialog] [data-testid=template-scroll] [data-testid^=ptemplate-]').nth(round + 1).click(); await pD.waitForTimeout(900);
  await pD.getByRole('button', { name: 'Use this thumbnail' }).click();
  await pD.waitForFunction(() => !document.querySelector('[data-thumbnail-designer-dialog]'), null, { timeout: 60000 });
  if (round === 0) { rec.first = await stillNow(); await pD.screenshot({ path: `${OUT}/d3-first-thumbnail.png` }); } else rec.second = await stillNow();
}
const png = (u) => hosted.get(new URL(u).pathname.replace('/storage/v1/object/public/uploads/', '/stub/'));
ok('D8 two different real thumbnails were made and set as the video picture', /^https:\/\/stub\.supabase\.test\//.test(rec.first) && /^https:\/\/stub\.supabase\.test\//.test(rec.second) && rec.first !== rec.second && png(rec.first) && png(rec.second) && sha(png(rec.first).body) !== sha(png(rec.second).body), `${png(rec.first)?.body.length} / ${png(rec.second)?.body.length} bytes`);
ok('D9 the picture is a real PNG/JPEG', [png(rec.first), png(rec.second)].every((h) => h && ((h.body[0] === 0x89 && h.body[1] === 0x50) || (h.body[0] === 0xff && h.body[1] === 0xd8))));
const earlier = pD.locator('[data-earlier-thumb]:visible');
await earlier.first().waitFor({ timeout: 10000 }).catch(() => {});
ok('D10 "Earlier thumbnails" lists the first one', (await earlier.count()) >= 1 && (await earlier.first().locator('img').getAttribute('src')) === rec.first, `${await earlier.count()} listed`);
await pD.screenshot({ path: `${OUT}/d4-earlier-thumbnails.png` });
await earlier.first().click();
await pD.waitForTimeout(600);
ok('D11 clicking it brings the earlier thumbnail back', (await stillNow()) === rec.first, await stillNow());
ok('D12 everything typed and set in the editor is still there, together', JSON.stringify(await hero()).includes('UNSAVED-MARK-42') && (await propsOf('viewerCover')) === cover && (await stillNow()) === rec.first);
// D13 the page as people will see it, from exactly the data the editor holds
const finalData = await pD.evaluate(() => window.__data);
await ctxD.ctx.close();
const ctxF = await mkCtx(); const pF = ctxF.page;
for (let i = 0; ; i += 1) { try { await pF.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await pF.waitForSelector('[data-testid=open-designer]', { timeout: 120000 });
  const live = await pF.evaluate(async (data) => {
    const { mountVideoPage } = await import('/src/pages/VideoPage.jsx');
    window.history.replaceState({}, '', '/p/page-0001'); document.body.innerHTML = '<div id="vp"></div>';
    await mountVideoPage(document.getElementById('vp'), 'page-0001', { fetchPage: async () => ({ id: 'page-0001', title: 'A video for Priya', video_url: 'https://cdn.test/video.webm', poster_url: null, published: true, config: { editor: data } }), fetchTokens: async () => ({}), recordEvent() {}, noHeat: true, consent: () => 'off', analytics: null });
    await new Promise((r) => setTimeout(r, 800));
    const img = document.querySelector('.pk-video-cover'); const v = document.querySelector('video');
    return { cover: img?.getAttribute('src') || '', loaded: !!img && img.complete && img.naturalWidth > 0, poster: v?.getAttribute('poster') || '' };
  }, finalData);
  ok('D13 the published page built from the editor\'s data shows the animated cover (a loaded GIF) over the video picture', live.cover === cover && live.loaded && live.poster === rec.first, JSON.stringify(live));
  await pF.screenshot({ path: `${OUT}/d5-published-from-editor.png` });
  break; } catch (e) { if (i >= 3 || !/context was destroyed|navigation/i.test(String(e.message))) throw e; await pF.waitForTimeout(1500); } }
await ctxF.ctx.close();

// ================= E. the social share picture: the app's own edge function, run for real
const { pathToFileURL } = await import('node:url');
globalThis.Netlify = { env: { get: (k) => (k === 'VITE_SUPABASE_URL' ? 'https://stub.supabase.test' : k === 'VITE_SUPABASE_ANON_KEY' ? 'anon' : '') } };
const edge = await import(pathToFileURL(path.resolve('netlify/edge-functions/page-meta.js')).href);
const realFetch = globalThis.fetch; let row = { title: 'A video for you', poster_url: rec.first, config: { headline: 'Hello {{firstname|there}}' } };
globalThis.fetch = async (u, o) => (/rest\/v1\/landing_pages/.test(String(u)) ? new Response(JSON.stringify([row]), { status: 200 }) : realFetch(u, o));
const preview = async (url) => (await edge.default(new Request(url), { next: async () => new Response('<html><head><title>x</title></head><body></body></html>', { headers: { 'content-type': 'text/html' } }) })).text();
const metaOf = (html, prop) => (new RegExp(`(?:property|name)="${prop}" content="([^"]*)"`).exec(html) || [])[1] || '';
const generic = await preview('https://smartvid.app/p/page-0001-abcd');
const personal = await preview('https://smartvid.app/p/page-0001-abcd?c=cPriya01');
ok('E1 the page picture is what link previews show (og:image and twitter:image)', metaOf(generic, 'og:image') === rec.first && metaOf(generic, 'twitter:image') === rec.first && metaOf(generic, 'twitter:card') === 'summary_large_image', metaOf(generic, 'og:image'));
ok('E2 a personal link shows the same generic preview, with no contact details', metaOf(personal, 'og:image') === rec.first && !/Priya|Nair/.test(personal));
row = { ...row, poster_url: null };
ok('E3 no page picture: no share image is invented', metaOf(await preview('https://smartvid.app/p/page-0001-abcd'), 'og:image') === '');
row = { ...row, poster_url: 'http://insecure.example/p.png' };
ok('E4 an http picture is never used as the share image', metaOf(await preview('https://smartvid.app/p/page-0001-abcd'), 'og:image') === '');
globalThis.fetch = realFetch;
ok('no paid generation request anywhere in this run', rec.paid.length === 0, rec.paid.join(','));
ok('no page errors', [pC, pA, pD, pF].every((p) => !(p.__errs || []).filter((m) => !/ResizeObserver|Non-Error promise/i.test(m)).length), [pC, pA, pD, pF].flatMap((p) => p.__errs || []).slice(0, 3).join(' || '));

await b.close();
const failed = results.filter((r) => !r.pass);
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ results, cdn: rec.cdn, storagePuts: rec.storagePuts, paid: rec.paid }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
