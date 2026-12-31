/* global process, console, document, localStorage, window */
// The customer workflow in the REAL running app (routed page, not the #/thumbnail-demo harness): Library -> a saved video's "Thumbnail" button
// -> the Thumbnail Studio drawer -> "Design with free templates" (the shared designer) -> contact -> one of the 30 layouts -> business branding ->
// approved website pictures -> edit -> PNG -> 600x338 GIF -> bulk for several contacts -> reload and recover the bulk campaign -> "Use this
// thumbnail" -> Save & Apply: the picture must land on THAT library video (and not the other one). Also counts every request that could be paid.
//   REAL: the app shell and router (#/library), LibraryPage, TemplateThumbnailModal, the designer, the browser render / GIF / zip, IndexedDB, the
//         app's own save path (thumbnailService -> generationHistory.setGenerationThumbnail -> localStorage video_history).
//   STUBBED (said plainly): no Clerk and no real Supabase. A fake Supabase session is put in localStorage (sb-stub-auth-token) so the app's code
//         believes it is signed in; https://stub.supabase.test answers the thumbnail edge function's `save` action (and nothing else), keeping the
//         bytes. https://cdn.test serves a real 4 s video (ffmpeg, from real photos) and the logo. /api/personalization/discover-assets (the website
//         research worker, which needs a signed-in session) answers in the worker's own response shape. The entitlement gate is NOT exercised.
//   Needs a dev server started with VITE_SUPABASE_URL=https://stub.supabase.test VITE_SUPABASE_ANON_KEY=stub on --url, and ffmpeg.
//   PLAYWRIGHT_MODULE=$(npm root -g)/playwright node tests/e2e/thumbnail-demo/appworkflow.mjs --out DIR [--url http://localhost:3142]
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './appworkflow-out'); const URL_ = arg('url', 'http://localhost:3142'); const PUB = path.resolve('public'); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + String(detail).slice(0, 300) : ''}`); };

// ---- real media
const need = (f) => { if (!fs.existsSync(f)) { console.error(`missing ${f}`); process.exit(2); } return f; };
const PH = need(`${PUB}/landing/style-clips/photo-product-spotlight.jpg`); const PH2 = need(`${PUB}/landing/caption-looks/brand.jpg`);
const VIDEO = `${OUT}/library-video.webm`;
execFileSync('ffmpeg', ['-y', '-v', 'error', '-loop', '1', '-t', '2', '-i', PH, '-loop', '1', '-t', '2', '-i', PH2, '-filter_complex', '[0:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360,setsar=1,fps=15,format=yuv420p[a];[1:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360,setsar=1,fps=15,format=yuv420p[b];[a][b]concat=n=2:v=1:a=0[o]', '-map', '[o]', '-c:v', 'libvpx', '-b:v', '600k', VIDEO]);
const VID = fs.readFileSync(VIDEO); const LOGO_FILE = need(`${PUB}/icon-512.png`); const PRODUCT = fs.readFileSync(PH); const TEAM = fs.readFileSync(need(`${PUB}/landing/style-clips/photo-circular-portrait.jpg`));
const SHOT = fs.readFileSync(need(`${PUB}/landing-previews/app-window.jpg`));

const stored = new Map(); const rec = { saves: [], paid: [], fnCalls: [], videoHits: { one: 0, two: 0 }, discover: 0 };
const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } }));
    // Stand-in signed-in session (the Supabase SDK reads this key for the stub project "stub"); expires far in the future so it never refreshes.
    localStorage.setItem('sb-stub-auth-token', JSON.stringify({ access_token: 'stub.jwt.token', refresh_token: 'stub', token_type: 'bearer', expires_in: 86400, expires_at: 4102444800, user: { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'qa@example.test', app_metadata: {}, user_metadata: {}, created_at: '2025-01-01T00:00:00Z' } }));
    if (!localStorage.getItem('video_history')) localStorage.setItem('video_history', JSON.stringify([
      { id: 'v-nair', type: 'video', url: 'https://cdn.test/nair.webm', prompt: 'Nair Dental intro', model: 'x', studio: 'video', timestamp: new Date().toISOString() },
      { id: 'v-lee', type: 'video', url: 'https://cdn.test/lee.webm', prompt: 'Lee Bakery intro', model: 'x', studio: 'video', timestamp: new Date(Date.now() - 5000).toISOString() }]));
  } catch { /* storage blocked */ }
});
await ctx.route('https://cdn.test/**', (r) => {
  const p = new URL(r.request().url()).pathname; const h = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
  if (p === '/nair.webm') { rec.videoHits.one += 1; return r.fulfill({ status: 200, contentType: 'video/webm', body: VID, headers: h }); }
  if (p === '/lee.webm') { rec.videoHits.two += 1; return r.fulfill({ status: 200, contentType: 'video/webm', body: VID, headers: h }); }
  const pics = { '/logo.png': [fs.readFileSync(LOGO_FILE), 'image/png'], '/product.jpg': [PRODUCT, 'image/jpeg'], '/team.jpg': [TEAM, 'image/jpeg'], '/shot.jpg': [SHOT, 'image/jpeg'] };
  if (pics[p]) return r.fulfill({ status: 200, contentType: pics[p][1], body: pics[p][0], headers: h });
  return r.fulfill({ status: 404, body: '' });
});
await ctx.route('https://stub.supabase.test/**', async (r) => {
  const q = r.request(); const u = new URL(q.url());
  if (/^\/functions\/v1\//.test(u.pathname)) {
    let body = {}; try { body = JSON.parse(q.postData() || '{}'); } catch { /* not json */ }
    rec.fnCalls.push(`${u.pathname} action=${body.action}`);
    if (u.pathname.endsWith('/ai-thumbnail-generator') && body.action === 'save' && body.imageB64) {
      const name = `lib-${stored.size + 1}.${/jpeg/.test(body.mime || '') ? 'jpg' : /webp/.test(body.mime || '') ? 'webp' : 'png'}`; stored.set(name, { body: Buffer.from(body.imageB64, 'base64'), type: body.mime || 'image/png' }); rec.saves.push(name);
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ imageUrl: `https://stub.supabase.test/storage/v1/object/public/thumbs/${name}` }) });
    }
    return r.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"error":"not stubbed"}' });
  }
  const pub = /^\/storage\/v1\/object\/public\/thumbs\/(.+)$/.exec(u.pathname); if (pub) { const h = stored.get(pub[1]); return h ? r.fulfill({ status: 200, contentType: h.type, body: h.body, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, body: '' }); }
  return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
});
const reply = () => ({ status: 'complete', jobId: 'job-nair', cached: false, providerAttempts: ['scrapling_beam'], result: { providerUsed: 'scrapling_beam', pages_crawled: 9,
  discovered_assets: [['logo', 'logo.png', 'Nair Dental logo', 1, 0.95], ['product', 'product.jpg', 'Whitening kit', 0.8, 0.7], ['team', 'team.jpg', 'The dentists', 0.6, 0.6]].map(([category, f, alt, relevance, quality]) => ({ id: `nair-${f}`, preview_url: `https://cdn.test/${f}`, source_page: `https://nair.example/${category}`, category, quality_score: quality, relevance_score: relevance, alt_text: alt, extraction_method: 'html', ...(category === 'logo' ? { isSiteLogo: true } : {}) })),
  business_profile: { name: 'Nair Dental', website: 'https://nair.example/', extraction_method: 'html', brand: { source_url: 'https://nair.example/', headline: 'A calmer dentist visit', primary_color: '#0b3d91', confidence: 0.8 }, offers: [{ text: 'Free first consult', source_url: 'https://nair.example/offers' }] } } });
await ctx.route('**/api/personalization/discover-assets*', (route) => { if (route.request().method() !== 'POST') return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"no such job"}' }); rec.discover += 1; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply()) }); });
const page = await ctx.newPage(); page.setDefaultTimeout(60000); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
page.on('request', (r) => { try { const u = new URL(r.url()); if (/openai|muapi|anthropic|replicate|fal\.run|stability|beam\.cloud|elevenlabs/i.test(u.hostname)) rec.paid.push(`${r.method()} ${u.hostname}${u.pathname}`); } catch { /* data */ } });

const dlg = () => page.locator('[data-thumb-free-host]');
const toTab = (name) => dlg().getByRole('tab', { name, exact: true }).click();
async function openFromLibrary() {
  rec.videoHits.one = 0; rec.videoHits.two = 0;
  await page.goto(`${URL_}/#/library`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Close' }).first().click({ timeout: 90000 }).catch(() => {});
  await page.getByRole('button', { name: 'Thumbnail' }).first().waitFor({ state: 'attached', timeout: 90000 }); await page.waitForTimeout(2500); rec.videoHits.one = 0; rec.videoHits.two = 0;
  await page.getByRole('button', { name: 'Thumbnail' }).first().click({ force: true });
  await page.locator('[data-action=open-free-designer]').click(); await page.locator('[data-thumb-free-host] [data-testid=thumbnail-designer]').waitFor({ timeout: 90000 });
}
const gotoDetails = async () => { await toTab('Personalize'); await dlg().getByRole('tab', { name: /2\. Contact details/ }).click(); };
const gotoLayouts = async () => { await toTab('Personalize'); await dlg().getByRole('tab', { name: /1\. Choose a layout/ }).click(); };
const png = async (buf) => ({ sig: buf.subarray(1, 4).toString() === 'PNG', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });
try {
  // 1. open an existing video
  await openFromLibrary();
  ok('1. the Library video\'s Thumbnail button opened the studio and its free designer', await dlg().isVisible());
  await page.screenshot({ path: `${OUT}/1-designer-in-studio.png` });
  await toTab('Video frames'); await dlg().getByRole('button', { name: 'Use the current video' }).click(); await page.waitForTimeout(8000); await page.screenshot({ path: `${OUT}/1b-video-frames.png` });
  ok('1. the designer loaded THAT video (nair.webm) after the click (the Library page may lazily preload the other card, so the strict "not the other video" check is step 11: the picture lands on Nair, never Lee)', rec.videoHits.one > 0 && (await dlg().locator('img,canvas').count()) > 1, `video requests since the click: nair=${rec.videoHits.one} lee=${rec.videoHits.two}`);
  // 2. contact / business
  await gotoDetails();
  await dlg().getByRole('textbox', { name: /^First name/ }).fill('Priya'); await dlg().getByRole('textbox', { name: /^Business name/ }).fill('Nair Dental'); await dlg().getByRole('textbox', { name: /^Website/ }).fill('nair.example');
  ok('2. contact and business typed', (await dlg().getByRole('textbox', { name: /^Business name/ }).inputValue()) === 'Nair Dental');
  // 3. one of the 30 premium layouts
  await gotoLayouts(); const ids = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-thumb-free-host] [data-testid^="ptemplate-"]')].map((e) => e.getAttribute('data-testid')))]);
  ok('3. 30 layouts are offered', ids.length >= 30, `${ids.length} layouts`);
  await dlg().locator('[data-testid=ptemplate-brand-spotlight]').first().click(); await page.waitForSelector('[data-thumb-free-host] [data-testid=personalize-applied]'); await page.waitForTimeout(1200);
  const canvasPng = async () => Buffer.from((await page.evaluate(() => document.querySelector('[data-thumb-free-host] [data-testid=designer-canvas]').toDataURL('image/png'))).split(',')[1], 'base64');
  const afterLayout = await canvasPng(); fs.writeFileSync(`${OUT}/3-layout.png`, afterLayout);
  ok('3. the layout is drawn (a real PNG of the canvas)', (await png(afterLayout)).sig);
  // 4+5. approved business assets from the (stubbed) Deep website discovery, then Apply business branding with the approved logo
  await gotoDetails(); const box = dlg().locator('[data-testid=website-pictures]'); await box.scrollIntoViewIfNeeded();
  await box.getByRole('button', { name: 'Deep' }).click(); await box.getByRole('textbox', { name: 'Business website to search' }).fill('nair.example'); await box.getByRole('button', { name: 'Find', exact: true }).click();
  await dlg().locator('[data-testid=website-picture-list]').waitFor({ timeout: 40000 });
  ok('5. Deep discovery listed the business\'s pictures (one call to the research worker)', rec.discover === 1 && (await dlg().locator('[data-testid=asset-label]').count()) >= 3, `calls ${rec.discover}`);
  await box.getByRole('button', { name: 'Use suggested picture as Business logo' }).click(); await page.waitForSelector('[data-thumb-free-host] [data-testid=website-picture-done]');
  await box.getByRole('button', { name: /^Picture Whitening kit/ }).click(); await box.getByRole('button', { name: 'Product photo', exact: true }).click(); await page.waitForTimeout(1200);
  const roles = await dlg().locator('[data-testid=asset-role]').allInnerTexts();
  ok('5. the logo and a product photo are approved for this business', roles.some((t) => /Business logo/.test(t)) && roles.some((t) => /Product photo/.test(t)), roles.join(', '));
  await dlg().locator('[data-testid=apply-branding]').click(); await page.waitForTimeout(1500);
  const noteTxt = (await dlg().locator('[data-testid=branding-note]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  const branded = await canvasPng(); fs.writeFileSync(`${OUT}/4-branded.png`, branded);
  ok('4. Apply business branding changed the picture and said what it did', !branded.equals(afterLayout), noteTxt.slice(0, 160));
  const withAsset = branded;
  // 6. edit: add a headline, type the contact's words
  await toTab('Layers'); await dlg().getByRole('button', { name: 'Headline', exact: true }).click(); await page.waitForSelector('#designer-text-content');
  await page.locator('#designer-text-content').fill('Priya, a video for Nair Dental'); await page.waitForTimeout(800);
  const edited = await canvasPng(); fs.writeFileSync(`${OUT}/6-edited.png`, edited);
  ok('6. editing changed the design', !edited.equals(withAsset));
  const exp = dlg().getByTestId('export-panel'); await exp.scrollIntoViewIfNeeded();
  // 8. GIF 600x338
  await exp.getByRole('button', { name: /Animated GIF and email-ready picture/ }).click(); await exp.getByRole('button', { name: /^Email preset/ }).click(); await exp.getByRole('button', { name: 'Create GIF' }).click();
  await page.waitForSelector('[data-thumb-free-host] [data-testid=gif-result]', { timeout: 120000 });
  const [dGif] = await Promise.all([page.waitForEvent('download'), dlg().getByTestId('gif-result').getByRole('button', { name: /^GIF$/ }).click()]); const gifPath = `${OUT}/export.gif`; await dGif.saveAs(gifPath);
  const gifBuf = fs.readFileSync(gifPath); const gw = gifBuf.readUInt16LE(6), gh = gifBuf.readUInt16LE(8); let frames = 0; for (let i = 0; i < gifBuf.length - 3; i++) if (gifBuf[i] === 0x00 && gifBuf[i + 1] === 0x21 && gifBuf[i + 2] === 0xf9) frames++;
  ok('8. exported a valid animated GIF at 600x338', gifBuf.subarray(0, 6).toString().startsWith('GIF8') && gw === 600 && gh === 338 && frames > 1, `${gw}x${gh}, ${frames} frames, ${gifBuf.length} bytes`);
  // 9. bulk for several contacts
  await toTab('Bulk'); const BN = 5; const rows = ['name,business,website']; ['Priya Nair,Nair Dental', 'Sam Lee,Lee Bakery', 'Ana Ruiz,Ruiz Fitness', 'Tom Wu,Wu Legal', 'Eva Roy,Roy Florist'].forEach((r) => rows.push(`${r},https://${r.split(',')[1].toLowerCase().replace(/\W/g, '')}.example`));
  await dlg().getByLabel('Contact list').fill(rows.join('\n')); await dlg().getByRole('button', { name: new RegExp(`^Generate ${BN} thumbnails`) }).click();
  await page.waitForFunction(() => /All \d+ are ready/.test(document.querySelector('[data-testid=bulk-notice]')?.textContent || ''), null, { timeout: 180000 });
  const zip1 = Number(/\((\d+)\)/.exec(await dlg().getByRole('button', { name: /Download \.zip/ }).innerText())?.[1] ?? 0); ok('9. bulk made a picture for every contact', zip1 === BN, `${zip1} of ${BN}`);
  await page.waitForTimeout(1500);
  // 10. reload and recover
  await openFromLibrary(); await toTab('Bulk');
  await dlg().getByTestId('bulk-resume').waitFor({ timeout: 30000 }); await dlg().getByTestId('bulk-resume-btn').click(); await page.waitForTimeout(1500);
  const zip2 = Number(/\((\d+)\)/.exec(await dlg().getByRole('button', { name: /Download \.zip/ }).innerText())?.[1] ?? 0); ok('10. after a reload the bulk campaign came back with its finished pictures', zip2 === BN, `${zip2} restored`);
  // 11. back on the Library video: hand the (single) thumbnail over; Save & Apply to THAT library item
  await toTab('Personalize'); await gotoLayouts(); await dlg().locator('[data-testid=ptemplate-brand-spotlight]').first().click(); await page.waitForSelector('[data-thumb-free-host] [data-testid=personalize-applied]'); await page.waitForTimeout(1200);
  await dlg().getByRole('radio', { name: 'PNG' }).click();
  await dlg().getByRole('button', { name: /Use this thumbnail/ }).click();
  await page.waitForFunction(() => /Save & Apply|Saved|Thumbnail ready|saved/i.test(document.body.innerText), null, { timeout: 60000 });
  await page.screenshot({ path: `${OUT}/11-saved-step.png` });
  await page.getByRole('button', { name: 'Done' }).waitFor({ timeout: 30000 });
  const savedBuf = rec.saves.length ? stored.get(rec.saves[rec.saves.length - 1]).body : null; const spm = savedBuf ? await png(savedBuf) : null; if (savedBuf) fs.writeFileSync(`${OUT}/saved-by-studio.png`, savedBuf);
  ok('7. the exported picture handed to the studio is a valid PNG at the designer size', !!spm && spm.sig && spm.w >= 1280 && spm.h >= 720, spm && `${spm.w}x${spm.h}, ${savedBuf.length} bytes`);
  ok('11. the studio saved the design (stub storage got the picture)', rec.saves.length >= 1, `${rec.saves.length} save(s): ${rec.fnCalls.join(' | ')}`);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.waitForTimeout(2500);
  const hist = await page.evaluate(() => JSON.parse(localStorage.getItem('video_history') || '[]'));
  const nair = hist.find((h) => /nair\.webm/.test(h.url)); const lee = hist.find((h) => /lee\.webm/.test(h.url)); fs.writeFileSync(`${OUT}/video_history.json`, JSON.stringify(hist, null, 1));
  ok('11. the thumbnail went to the correct Library video (Nair) and not to the other (Lee)', !!nair?.thumbnail_url && /stub\.supabase\.test/.test(nair.thumbnail_url) && !lee?.thumbnail_url, `nair=${nair?.thumbnail_url} lee=${lee?.thumbnail_url}`);
  // zero paid requests
  ok('no paid AI request (MuAPI / OpenAI / Anthropic / Replicate / fal / Stability / Beam / ElevenLabs) in the whole run', rec.paid.length === 0, rec.paid.join(' | '));
  ok('the only edge-function calls were the thumbnail picture\'s own `save`', rec.fnCalls.every((c) => /ai-thumbnail-generator action=save$/.test(c)), [...new Set(rec.fnCalls)].join(' | ') || 'none');
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (e) { await page.screenshot({ path: `${OUT}/failure.png` }).catch(() => {}); ok('suite ran without throwing', false, (e.stack || e.message).split('\n').slice(0, 4).join(' / ')); }
await b.close();
const failed = results.filter((r) => !r.pass); fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(results, null, 1)); console.log(`\n${results.length - failed.length}/${results.length} passed`); process.exit(failed.length ? 1 : 0);
