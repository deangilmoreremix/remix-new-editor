/* global process, console, window, document, localStorage, createImageBitmap, OffscreenCanvas, atob, Buffer, URL, Blob */
// "From a personalized image to a thumbnail" in REAL Chromium: the Personalization Modal's result screen -> "Design a thumbnail" -> the shared
// designer dialog (designerDialog.js) opens on the picture -> a field is edited (a headline is added and typed) -> "Use this thumbnail" ->
// the app's own upload code saves it -> the result screen shows "Thumbnail saved" with the link.
//   Real: the exported ResultView component (mounted by tests/e2e/thumbnail-demo/harness/mountResultView.jsx), the button, designerDialog.js, the designer,
//         the app's upload code (uploadFileToSupabase), the picture loader.
//   STAND-INS (said plainly): the personalized picture is a real image served from https://cdn.test (CORS open) instead of a freshly generated one
//         (generating needs credits and a signed-in account); https://stub.supabase.test stands in for Supabase storage. The modal's generation step was NOT run.
//   Needs a dev server started with VITE_SUPABASE_URL=https://stub.supabase.test VITE_SUPABASE_ANON_KEY=stub on --url (default :3101).
//   PLAYWRIGHT_MODULE=$(npm root -g)/playwright node tests/e2e/thumbnail-demo/personalizedimage.mjs --out DIR
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './personalizedimage-out'); const URL_ = arg('url', 'http://localhost:3101'); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + String(detail).slice(0, 240) : ''}`); };
const SRC = fs.readFileSync(path.resolve('public/landing-previews/app-window.jpg'));
const LOGO = fs.readFileSync(path.resolve('public/icon-512.png'));
const hosted = new Map(); const rec = { puts: 0, paid: [] };
function multipartFile(buf, ct) {
  const m = /boundary=(.+)$/i.exec(ct || ''); if (!m) return { body: buf, type: 'application/octet-stream' };
  const delim = Buffer.from(`--${m[1]}`); let pos = buf.indexOf(delim);
  while (pos >= 0) { const next = buf.indexOf(delim, pos + delim.length); if (next < 0) break; const part = buf.subarray(pos + delim.length + 2, next - 2); const cut = part.indexOf('\r\n\r\n'); const head = part.subarray(0, cut).toString('latin1');
    if (/filename=/i.test(head) || /name=""/.test(head)) return { body: part.subarray(cut + 4), type: (/content-type:\s*([^\r\n]+)/i.exec(head) || [])[1] || 'application/octet-stream' }; pos = next; }
  return { body: buf, type: 'application/octet-stream' };
}
const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {})); const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } });
await ctx.route('https://cdn.test/**', (r) => { const u = new URL(r.request().url()); if (u.pathname === '/personalized.jpg') return r.fulfill({ status: 200, contentType: 'image/jpeg', body: SRC, headers: { 'access-control-allow-origin': '*' } }); if (u.pathname === '/logo.png') return r.fulfill({ status: 200, contentType: 'image/png', body: LOGO, headers: { 'access-control-allow-origin': '*' } }); return r.fulfill({ status: 404, body: 'no' }); });
await ctx.route('https://stub.supabase.test/**', async (r) => {
  const q = r.request(); const url = new URL(q.url()); const up = /^\/storage\/v1\/object\/uploads\/(.+)$/.exec(url.pathname);
  if (up && /^(POST|PUT)$/.test(q.method())) { const { body, type } = multipartFile(q.postDataBuffer() || Buffer.alloc(0), q.headers()['content-type']); hosted.set(`/stub/${up[1]}`, { body, type }); rec.puts += 1; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Key: `uploads/${up[1]}`, Id: 'x' }) }); }
  const pub = /^\/storage\/v1\/object\/public\/uploads\/(.+)$/.exec(url.pathname); if (pub) { const h = hosted.get(`/stub/${pub[1]}`); return h ? r.fulfill({ status: 200, contentType: h.type, body: h.body, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, body: 'no' }); }
  return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
});
const page = await ctx.newPage(); page.setDefaultTimeout(60000); let logoFetched = 0; page.on('request', (r) => { if (/cdn\.test\/logo\.png/.test(r.url())) logoFetched += 1; }); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
page.on('request', (r) => { try { if (/openai|muapi|api\.anthropic|replicate|fal\.run|stability/i.test(new URL(r.url()).hostname)) rec.paid.push(r.url()); } catch { /* */ } });
await page.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 });
for (let a = 0; a < 4; a++) {
  try { await page.evaluate(async () => { const el = document.createElement('div'); el.id = 'pi-host'; el.style.cssText = 'position:fixed;inset:0;overflow:auto;background:#0b0b10;padding:16px;z-index:1000'; document.body.appendChild(el); const m = await import('/tests/e2e/thumbnail-demo/harness/mountResultView.jsx'); m.mountResultView(el, 'https://cdn.test/personalized.jpg', { client: { id: 'client-nair', businessName: 'Nair Dental', website: 'https://nairdental.example', offer: 'Free first exam', callToAction: 'Book now', brandColors: { primary: '#0e7490' } }, assets: { primaryLogo: { url: 'https://cdn.test/logo.png' }, products: [] } }); }); break; }
  catch (e) { if (!/context was destroyed|navigation/i.test(e.message) || a === 3) throw e; await page.waitForSelector('[data-testid=thumbnail-demo]', { timeout: 120000 }); }
}
try {
  const btn = page.getByTestId('pz-design-thumbnail'); await btn.waitFor();
  ok('result screen offers "Design a thumbnail" for an https personalized picture', await btn.isVisible());
  await btn.click(); const dlg = page.locator('[data-thumbnail-designer-dialog]'); await dlg.waitFor();
  ok('the shared designer dialog opened', await dlg.isVisible());
  await page.waitForSelector('[data-thumbnail-designer-dialog] [data-testid=thumbnail-designer]');
  // the designer must have the personalized picture as its background
  await page.waitForTimeout(2000);
  const bgSeen = await page.evaluate(() => { const c = document.querySelector('[data-thumbnail-designer-dialog] canvas'); if (!c) return null; const x = c.getContext('2d', { willReadFrequently: true }); const d = x.getImageData(0, 0, c.width, c.height).data; let nonBlank = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 30) nonBlank++; return { w: c.width, h: c.height, nonBlank }; });
  ok('the picture is drawn on the designer canvas', bgSeen && bgSeen.nonBlank > 200, JSON.stringify(bgSeen));
  // the business being personalized travelled with the picture: the designer shows its name and logo (nothing typed in the designer)
  const biz = await page.evaluate(() => { const d = document.querySelector('[data-thumbnail-designer-dialog]'); const vals = [...d.querySelectorAll('input,textarea')].map((i) => i.value); const imgs = [...d.querySelectorAll('img')].map((i) => i.src); return { hasName: vals.some((v) => /Nair Dental/.test(v)) || /Nair Dental/.test(d.innerText), vals: vals.filter(Boolean).slice(0, 8), logoSeen: imgs.some((s) => /logo\.png/.test(s)) || document.body.innerHTML.includes('cdn.test/logo.png') }; });
  ok('the designer opened with the business being personalized (name from its profile)', biz.hasName, JSON.stringify(biz));
  await page.waitForTimeout(1500);
  // A request alone does not prove the logo loaded: the designer swallows a failed or undecodable picture and shows a message instead.
  // The layout cards say "Uses their logo" only once the logo has actually decoded into a picture slot (a failed load shows the message instead).
  const logoState = await page.evaluate(() => { const t = document.querySelector('[data-thumbnail-designer-dialog]').textContent || ''; return { decoded: /Uses their logo/.test(t), loadError: /could not be loaded here/i.test(t) }; });
  ok('the business\'s approved logo was loaded and decoded by the designer (no load error shown)', logoFetched > 0 && logoState.decoded && !logoState.loadError, `${logoFetched} request(s); ${JSON.stringify(logoState)}`);
  await page.screenshot({ path: `${OUT}/1-designer-opened.png` });
  // edit a field: add a headline and type into it
  await dlg.getByRole('button', { name: 'Headline', exact: true }).click(); await page.waitForSelector('#designer-text-content');
  const WORDS = 'Priya, this is for Nair Dental'; await page.locator('#designer-text-content').fill(WORDS); await page.waitForTimeout(700);
  ok('the edited words are in the text field', (await page.locator('#designer-text-content').inputValue()) === WORDS);
  await page.screenshot({ path: `${OUT}/2-edited.png` });
  await dlg.getByRole('button', { name: /Use this thumbnail/ }).click();
  await page.getByTestId('pz-design-result').waitFor({ timeout: 60000 });
  ok('the dialog closed and the result screen says "Thumbnail saved"', (await dlg.count()) === 0 && /Thumbnail saved/.test(await page.getByTestId('pz-design-result').innerText()));
  const href = await page.getByTestId('pz-design-result').locator('a').getAttribute('href');
  ok('the saved link is an https storage address (stand-in storage)', /^https:\/\/stub\.supabase\.test\/storage\/v1\/object\/public\/uploads\/.+\.(png|jpe?g|webp)$/.test(href || ''), href);
  const h = hosted.get(new URL(href).pathname.replace('/storage/v1/object/public/uploads/', '/stub/'));
  ok('the storage stand-in received the picture from the app\'s own upload code', rec.puts === 1 && h && h.body.length > 5000, `${rec.puts} upload, ${h && h.body.length} bytes, ${h && h.type}`);
  if (h) fs.writeFileSync(`${OUT}/saved-thumbnail.${/png/.test(h.type) ? 'png' : /webp/.test(h.type) ? 'webp' : 'jpg'}`, h.body);
  // the saved picture is the personalized picture WITH the edit: decode both in the page and compare
  const cmp = h ? await page.evaluate(async ({ saved, savedType, src }) => {
    const dec = async (b64, type) => { const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const bm = await createImageBitmap(new Blob([bytes], { type })); const c = new OffscreenCanvas(640, 360); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0, 640, 360); return { w: bm.width, h: bm.height, d: x.getImageData(0, 0, 640, 360).data }; };
    const S = await dec(saved, savedType), O = await dec(src, 'image/jpeg'); let diffAll = 0, n = 0, same = 0;
    for (let y = 0; y < 360; y++) for (let xx = 0; xx < 640; xx++) { const i = (y * 640 + xx) * 4; const d = (Math.abs(S.d[i] - O.d[i]) + Math.abs(S.d[i + 1] - O.d[i + 1]) + Math.abs(S.d[i + 2] - O.d[i + 2])) / 3; diffAll += d; n++; if (d < 12) same++; }
    return { w: S.w, h: S.h, meanDiff: +(diffAll / n).toFixed(2), sameShare: +(same / n).toFixed(3) };
  }, { saved: h.body.toString('base64'), savedType: h.type, src: SRC.toString('base64') }) : null;
  ok('the saved picture still shows the personalized picture (most pixels unchanged) and the edit changed some', cmp && cmp.sameShare > 0.5 && cmp.sameShare < 0.9995, JSON.stringify(cmp));
  ok('the saved picture is 16:9 and large enough', cmp && Math.abs(cmp.w / cmp.h - 16 / 9) < 0.02 && cmp.w >= 600, cmp && `${cmp.w}x${cmp.h}`);
  await page.screenshot({ path: `${OUT}/3-result-saved.png` });
  // closing without a picture returns the screen to normal (no stale link, no error): open again and Close
  await page.getByTestId('pz-design-thumbnail').click(); await dlg.waitFor(); await dlg.locator('[data-designer-close]').click(); await page.waitForFunction(() => !document.querySelector('[data-thumbnail-designer-dialog]'));
  ok('Close returns to the result screen without an error', (await page.getByTestId('pz-design-error').count()) === 0);
  await page.getByTestId('pz-result-back-to-editing').click(); ok('"Back to editing" still works after the handoff', await page.evaluate(() => window.__backToEditing === true));
  ok('no paid / AI request was made', rec.paid.length === 0, rec.paid.join(','));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (e) { await page.screenshot({ path: `${OUT}/failure.png` }).catch(() => {}); ok('suite ran without throwing', false, e.stack || e.message); }
await b.close(); const failed = results.filter((r) => !r.pass); fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(results, null, 1)); console.log(`\n${results.length - failed.length}/${results.length} passed`); process.exit(failed.length ? 1 : 0);
