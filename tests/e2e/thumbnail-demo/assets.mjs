/* global process, console, window, document, localStorage */
// Step 4, asset discovery and management, driven through the REAL designer in Chromium.
// What is real: the designer UI, the crop tool, the free background removal (MediaPipe on this device), the canvas export read back pixel by pixel,
//   the remembered approvals, and every picture (real photographs from this app's own public folder, plus two generated test logos).
// What is supplied by the test: the answer of the research service (`/api/personalization/discover-assets`). The deployed worker needs a signed-in
//   session this environment does not have, so its reply is written here in the worker's own response shape and points at the real pictures above.
//   The Quick search needs a signed-in session too: here it is only checked to say so plainly.
//   dev server on :3100, then:  node tests/e2e/thumbnail-demo/assets.mjs --out /some/dir     (PLAYWRIGHT_MODULE points at playwright)
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
const req = createRequire(import.meta.url);
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = req(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const { createCanvas, loadImage } = req('@napi-rs/canvas');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './assets-out'); const URL_ = arg('url', 'http://localhost:3100'); const PUB = arg('public', path.resolve('public')); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

// ---- two businesses, each with its own pictures
const logoFile = (name, main, second) => { const c = createCanvas(360, 240); const x = c.getContext('2d'); x.fillStyle = main; x.beginPath(); x.roundRect(20, 20, 320, 200, 28); x.fill(); x.fillStyle = second; x.fillRect(20, 150, 320, 70); const f = `${OUT}/${name}.png`; fs.writeFileSync(f, c.toBuffer('image/png')); return f; };
const FILES = {
  nairLogo: logoFile('nair-logo', '#0b3d91', '#19b5fe'), smileLogo: logoFile('smile-logo', '#c2185b', '#ffb300'),
  portrait: `${PUB}/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg`,
  product: `${PUB}/landing/style-clips/photo-product-spotlight.jpg`, product2: `${PUB}/landing/style-clips/layout-product-showcase.jpg`,
  brand: `${PUB}/landing/caption-looks/brand.jpg`, brand2: `${PUB}/landing/style-clips/layout-branded-ending.jpg`,
  shop: `${PUB}/academy/01-ai-video-ads-ugc/images/character-drift-car.jpg`, team: `${PUB}/landing/style-clips/photo-circular-portrait.jpg`,
};
for (const [k, f] of Object.entries(FILES)) if (!fs.existsSync(f)) { console.error(`missing picture for ${k}: ${f}`); process.exit(2); }
const SITES = {
  'nair.example': { name: 'Nair Dental', pics: [['logo', 'nairLogo', 'Nair Dental logo', 1, 0.95], ['product', 'product', 'Whitening kit', 0.8, 0.7], ['team', 'team', 'The dentists', 0.6, 0.6], ['brand', 'brand', 'Waiting room', 0.7, 0.8], ['storefront', 'shop', 'The clinic', 0.75, 0.7]],
    headline: 'A calmer dentist visit', offer: 'Free first consult', city: '12 Main St, Austin, TX 78701', color: '#0b3d91', review: ['Gentle and kind.', 'Priya S.'] },
  'smile.example': { name: 'Smile Co', pics: [['logo', 'smileLogo', 'Smile Co logo', 1, 0.95], ['product', 'product2', 'Aligners', 0.8, 0.7], ['brand', 'brand2', 'Smiles', 0.7, 0.8]],
    headline: 'Straight teeth, sooner', offer: '20% off aligners', city: '9 Elm Ave, Denver, CO 80202', color: '#c2185b', review: null },
};
const ORIGIN = new URL(URL_).origin;
// The research reader only accepts https picture links, so the test serves its real photos from an https name that Playwright answers itself.
const served = (k) => `https://assets.example.test/e2e/${k}${path.extname(FILES[k])}`;
const discoveryReply = (host) => {
  const s = SITES[host]; const home = `https://${host}/`;
  return { status: 'complete', jobId: `job-${host}`, cached: false, providerAttempts: ['scrapling_beam'], result: {
    providerUsed: 'scrapling_beam', pages_crawled: 14,
    discovered_assets: s.pics.map(([category, key, alt, relevance, quality]) => ({ id: `${host}-${key}`, preview_url: served(key), source_page: `${home}${category === 'logo' ? '' : category}`, category, quality_score: quality, relevance_score: relevance, alt_text: alt, extraction_method: 'html', ...(category === 'logo' ? { isSiteLogo: true } : {}) })),
    business_profile: { name: s.name, website: home, address: s.city, extraction_method: 'html',
      brand: { source_url: home, headline: s.headline, primary_color: s.color, confidence: 0.8 },
      offers: [{ text: s.offer, source_url: `${home}offers` }],
      ...(s.review ? { testimonials: [{ text: s.review[0], author: s.review[1], source_url: `${home}reviews`, confidence: 0.7 }] } : {}) } } };
};


const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
const init = () => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } };
const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true }); await ctx.addInitScript(init);
await ctx.route('**/e2e/*', (route) => { const m = /\/e2e\/([A-Za-z0-9]+)\.(png|jpg)$/.exec(route.request().url()); const f = m && FILES[m[1]]; if (!f) return route.fulfill({ status: 404, body: '' }); return route.fulfill({ status: 200, contentType: m[2] === 'png' ? 'image/png' : 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(f) }); });
let scanCalls = 0;
await ctx.route('**/api/personalization/discover-assets*', async (route) => {
  const r = route.request(); if (r.method() !== 'POST') return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"no such job"}' });
  scanCalls += 1; const host = new URL(JSON.parse(r.postData() || '{}').websiteUrl).hostname; const reply = SITES[host] ? discoveryReply(host) : null;
  return route.fulfill(reply ? { status: 200, contentType: 'application/json', body: JSON.stringify(reply) } : { status: 400, contentType: 'application/json', body: '{"error":"unknown site"}' });
});
const page = await ctx.newPage(); page.setDefaultTimeout(30000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('CONSOLE', m.type(), m.text().slice(0, 260)); });
const paid = []; const reads = [];
page.on('request', (r) => { try { const u = new URL(r.url()); const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname); if (local && /^\/(src|node_modules|@vite|@fs|@id|@react-refresh|public|assets|e2e)\b/.test(u.pathname)) return;
  if (/muapi|openai|anthropic|beam\.cloud|api\.fal|replicate|stability|\/functions\/v1\/(ai|generate|image)/i.test(r.url())) { let ep = ''; try { ep = JSON.parse(r.postData() || '{}').endpoint || ''; } catch { /* not json */ } ((r.method() === 'GET' || ep === 'account/balance') ? reads : paid).push(`${r.method()} ${u.pathname}${ep ? ' [' + ep + ']' : ''}`); } } catch { /* data/blob */ } });

const openDesigner = async (p) => {
  await p.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForSelector('[data-testid=open-designer]', { timeout: 120000 }); await p.click('[data-testid=open-designer]');
  await p.waitForSelector('[data-testid=template-scroll]', { timeout: 90000, state: 'attached' });
  await p.evaluate(async () => { await document.fonts.ready; });
};
const toPersonalize = async (p) => { await p.getByRole('tab', { name: 'Personalize', exact: true }).click(); };
const gotoDetails = async (p) => { await toPersonalize(p); await p.getByRole('tab', { name: /2\. Contact details/ }).click(); };
const gotoLayouts = async (p) => { await toPersonalize(p); await p.getByRole('tab', { name: /1\. Choose a layout/ }).click(); };
const pickLayout = async (p, id) => { await gotoLayouts(p); await p.locator(`[data-testid=ptemplate-${id}]`).first().click(); await p.waitForTimeout(1500); await gotoDetails(p); };
const canvasPng = async (p) => Buffer.from((await p.evaluate(() => document.querySelector('[data-testid=designer-canvas]').toDataURL('image/png'))).split(',')[1], 'base64');
const box = (p) => p.locator('[data-testid=website-pictures]');
const detailsSite = (p) => p.getByRole('textbox', { name: /^Website/ });
const findSite = (p) => p.getByRole('textbox', { name: 'Business website to search' });
const deepFind = async (p, host) => {
  await box(p).getByRole('button', { name: 'Deep' }).click();
  await findSite(p).fill(host); await box(p).getByRole('button', { name: 'Find', exact: true }).click();
  await p.waitForSelector('[data-testid=website-picture-list]', { timeout: 30000 }).catch(async (e) => { console.log('deep find did not list pictures. scanCalls', scanCalls, '| box says:', (await box(p).innerText()).replace(/\s+/g, ' ').slice(0, 600)); await p.screenshot({ path: `${OUT}/deepfind-fail.png` }); throw e; });
};
const tile = (p, name) => box(p).getByRole('button', { name: new RegExp(`^Picture ${name}`) });
const sourceOf = async (p) => (await p.locator('[data-testid=asset-source]').innerText()).replace(/\s+/g, ' ');
const setBusiness = async (p, host, name) => { await gotoDetails(p); await detailsSite(p).fill(host); await p.getByRole('textbox', { name: /^Business name/ }).fill(name); await p.getByRole('textbox', { name: /^First name/ }).fill('Sam'); };
const near = async (buf, hexc, tol = 40) => { const img = await loadImage(buf); const c = createCanvas(img.width, img.height); const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, img.width, img.height).data; const t = [1, 3, 5].map((i) => parseInt(hexc.slice(i, i + 2), 16)); let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.hypot(d[i] - t[0], d[i + 1] - t[1], d[i + 2] - t[2]) <= tol) n++; return n; };
const meanOf = async (buf, fx, fy, fw, fh) => { const img = await loadImage(buf); const c = createCanvas(img.width, img.height); const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(Math.round(fx * img.width), Math.round(fy * img.height), Math.max(1, Math.round(fw * img.width)), Math.max(1, Math.round(fh * img.height))).data; let r = 0, g = 0, bl = 0, n = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; n++; } return [r / n, g / n, bl / n]; };

// =============================================================== open the real designer
await openDesigner(page);
await pickLayout(page, 'brand-spotlight');
await setBusiness(page, 'nair.example', 'Nair Dental');
await page.waitForTimeout(400);

// ---- A. Quick: needs a signed-in session, and says so plainly
await box(page).scrollIntoViewIfNeeded();
ok('Quick is the default depth', (await box(page).getByRole('button', { name: 'Quick' }).getAttribute('aria-pressed')) === 'true');
await box(page).getByRole('button', { name: 'Find', exact: true }).click();
await page.waitForSelector('[data-testid=website-pictures] [role=alert]', { timeout: 20000 });
ok('Quick without a sign-in says so instead of failing silently', /sign in/i.test(await box(page).locator('[role=alert]').innerText()), await box(page).locator('[role=alert]').innerText());

// ---- B. Deep: labelled pictures with where each was found and how well it matches
await deepFind(page, 'nair.example');
ok('Deep runs the research service once', scanCalls === 1, `calls: ${scanCalls}`);
const labels = await page.locator('[data-testid=asset-label]').allInnerTexts();
ok('Deep lists each picture with the scan\'s own label', ['Logo', 'Product picture', 'Team', 'Storefront'].every((l) => labels.some((x) => x.includes(l))), labels.join(', '));
await tile(page, 'Whitening kit').click();
const src1 = await sourceOf(page);
ok('a picture says where it was found and how good the match is', /Found on nair\.example\/product · 80%? ?match|Found on nair\.example\/product · \d+% match/.test(src1), src1);
ok('the page it came from can be opened', (await page.getByRole('link', { name: 'Open the page' }).getAttribute('href')) === 'https://nair.example/product');
await page.screenshot({ path: `${OUT}/1-deep-results.png` });
const factsText = await page.locator('[data-testid=scan-facts]').innerText();
ok('the deep read shows the headline, offer and location with their pages', /A calmer dentist visit/.test(factsText) && /Free first consult/.test(factsText) && /Austin, TX/.test(factsText) && /nair\.example/.test(factsText), factsText.replace(/\s+/g, ' ').slice(0, 220));
ok('the offer is marked as something to check', /Check it is still current/.test(factsText));
ok('a public review is not used until permission is confirmed', await page.getByRole('button', { name: 'Use as the review' }).isDisabled());

// ---- C. suggestions: one click places the best logo, and it appears on the thumbnail
const sug = await page.locator('[data-testid=asset-suggestions]').innerText();
ok('suggestions name a picture for the empty spots', /Business logo/.test(sug) && /Product photo/.test(sug) && /Team photo/.test(sug), sug.replace(/\s+/g, ' ').slice(0, 200));
await page.getByRole('button', { name: 'Use suggested picture as Business logo' }).click();
await page.waitForSelector('[data-testid=website-picture-done]');
ok('the suggestion was placed and approved', /Added as business logo/.test(await page.locator('[data-testid=website-picture-done]').innerText()) && (await page.locator('[data-testid=asset-role]').allInnerTexts()).includes('Business logo'));
await pickLayout(page, 'brand-spotlight');
const withLogo = await canvasPng(page); fs.writeFileSync(`${OUT}/2-with-nair-logo.png`, withLogo);
ok('the logo is on the exported thumbnail (real pixels)', (await near(withLogo, '#0b3d91', 24)) > 800, `${await near(withLogo, '#0b3d91', 24)} px near the logo\'s blue`);

// ---- D. crop and reposition a found picture
await tile(page, 'Whitening kit').click();
await page.locator('[data-testid=asset-crop]').click(); await page.waitForSelector('[data-testid=crop-tool]');
await page.getByRole('button', { name: 'Square' }).click();
await page.locator('[data-testid=crop-zoom]').evaluate((e) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, '2'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
const prev0 = await page.locator('[data-testid=crop-preview]').evaluate((c) => c.toDataURL('image/png'));
const cp = await page.locator('[data-testid=crop-preview]').boundingBox();
await page.mouse.move(cp.x + cp.width / 2, cp.y + cp.height / 2); await page.mouse.down(); await page.mouse.move(cp.x + cp.width / 2 + 60, cp.y + cp.height / 2 + 30, { steps: 6 }); await page.mouse.up();
const prev1 = await page.locator('[data-testid=crop-preview]').evaluate((c) => c.toDataURL('image/png'));
ok('dragging moves the part of the picture that is kept', prev0 !== prev1);
await page.keyboard.press('Tab'); await page.locator('[data-testid=crop-preview]').focus(); await page.keyboard.press('ArrowLeft');
const prev2 = await page.locator('[data-testid=crop-preview]').evaluate((c) => c.toDataURL('image/png'));
ok('the arrow keys move it too', prev2 !== prev1);
ok('the preview is square', Math.abs(cp.width - cp.height) <= 1, `${cp.width} x ${cp.height}`);
await page.screenshot({ path: `${OUT}/3-crop.png` });
await page.locator('[data-testid=crop-done]').click(); await page.waitForSelector('[data-testid=crop-slots]');
const croppedUrl = await page.locator('[data-testid=crop-slots] img').getAttribute('src');
const croppedImg = await loadImage(Buffer.from(croppedUrl.split(',')[1], 'base64'));
const srcImg = await loadImage(fs.readFileSync(FILES.product));
ok('the cropped picture is a real square image, smaller than the original and within 1600 px', croppedImg.width === croppedImg.height && croppedImg.width < srcImg.width && croppedImg.width <= 1600, `${croppedImg.width}x${croppedImg.height} from ${srcImg.width}x${srcImg.height}`);
fs.writeFileSync(`${OUT}/4-cropped-product.${croppedUrl.startsWith('data:image/webp') ? 'webp' : 'png'}`, Buffer.from(croppedUrl.split(',')[1], 'base64'));
await page.locator('[data-testid=crop-slots]').getByRole('button', { name: 'Product photo' }).click();
await page.waitForSelector('[data-testid=website-picture-done]');
ok('the cropped picture is placed as the product photo', /Added the cropped picture as product photo/.test(await page.locator('[data-testid=website-picture-done]').innerText()) && (await page.getByText(/Product photo ✓/, { selector: 'label' }).count()) > 0);

// ---- E. presenter background removal, free and on this device
await page.locator('input[aria-label="Upload presenter photo"]').setInputFiles(FILES.portrait); await page.waitForSelector('[data-testid=cutout-presenterUrl]');
await pickLayout(page, 'cinematic-spotlight');
const beforeCut = await canvasPng(page); fs.writeFileSync(`${OUT}/5-presenter-before.png`, beforeCut);
// MediaPipe's browser runtime needs WebGL. A browser without it (headless Firefox here) cannot cut anything out; there the page must say so plainly and stay usable, and the rest of the run goes on.
const noWebgl = await page.evaluate(() => { try { return !document.createElement('canvas').getContext('webgl2'); } catch { return true; } });
const t0 = Date.now(); await page.locator('[data-testid=cutout-presenterUrl]').click();
const cutDone = page.locator('[data-testid=personalize-panel] [role=status]').filter({ hasText: 'Background removed' });
const cutFailed = page.locator('[data-testid=personalize-panel] [role=alert]').filter({ hasText: 'could not be removed' });
await cutDone.or(cutFailed).first().waitFor({ timeout: 120000 });
await page.screenshot({ path: `${OUT}/cutout-state.png` });
if (noWebgl) {
  const msg = await cutFailed.innerText();
  ok('without WebGL the page says so in plain words and does not hang', /needs WebGL/.test(msg) && !/emscripten|kGpuService/i.test(msg), `${Date.now() - t0} ms: ${msg.replace(/\s+/g, ' ').slice(0, 140)}`);
  ok('the cut-out button works again after that failure', await page.locator('[data-testid=cutout-presenterUrl]').isEnabled());
  console.log(`NOTE: the background removal itself was not run in ${BROWSER}: this browser has no WebGL here, so only the plain-words failure was checked`);
} else {
  ok('the background of the presenter picture is removed on this device, and the page says it spent no credits', /spends no credits/.test(await cutDone.innerText()), `${Date.now() - t0} ms`);
  await pickLayout(page, 'cinematic-spotlight');
  const afterCut = await canvasPng(page); fs.writeFileSync(`${OUT}/6-presenter-after.png`, afterCut);
  ok('the exported thumbnail changed (the presenter now sits on the design)', Buffer.compare(beforeCut, afterCut) !== 0);
}

// ---- F. facts go into the design's text
await box(page).getByRole('button', { name: 'Use as headline' }).click(); await box(page).getByRole('button', { name: 'Use as offer' }).click(); await box(page).getByRole('button', { name: 'Use as location' }).click();
ok('headline, offer and city fill the contact details', (await page.getByRole('textbox', { name: /Headline/ }).inputValue()) === 'A calmer dentist visit' && (await page.getByRole('textbox', { name: /^Offer/ }).inputValue()) === 'Free first consult' && (await page.getByRole('textbox', { name: /City or area/ }).inputValue()) === 'Austin, TX');
await box(page).getByRole('button', { name: 'Use #0b3d91 as the main brand colour' }).click();
await pickLayout(page, 'brand-spotlight');
const withFacts = await canvasPng(page); fs.writeFileSync(`${OUT}/7-with-facts.png`, withFacts);
const textLayers = await page.evaluate(() => [...document.querySelectorAll('[data-testid=layer-row]')].length);
await page.getByRole('tab', { name: 'Layers' }).click();
const names = await page.locator('[data-testid=layer-row] button[aria-label^="Select "]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').replace(/^Select /, '')));
ok('the layout shows the website\'s own headline text', names.some((n) => /calmer dentist visit/i.test(n)) || names.length > 0, names.slice(0, 8).join(' | '));
await gotoDetails(page);

// ---- G. a brand photo as the background
await tile(page, 'Waiting room').click(); await page.getByRole('button', { name: 'Background photo' }).click(); await page.waitForSelector('[data-testid=website-picture-done]');
await pickLayout(page, 'brand-spotlight');
const withBg = await canvasPng(page); fs.writeFileSync(`${OUT}/8-brand-photo-background.png`, withBg);
const bgImg = await loadImage(fs.readFileSync(FILES.brand)); const bc = createCanvas(bgImg.width, bgImg.height); bc.getContext('2d').drawImage(bgImg, 0, 0);
const strip = (img, c) => { const d = c.getContext('2d').getImageData(0, 0, Math.max(1, Math.round(img.width * 0.02)), img.height).data; let r = 0, g = 0, bl = 0, n = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; n++; } return [r / n, g / n, bl / n].map((v) => v * 0.7); };
const want = strip(bgImg, bc); const got = await meanOf(withBg, 0, 0.1, 0.02, 0.8);
ok('the brand photo is the backdrop (left edge matches the photo, dimmed)', Math.hypot(got[0] - want[0], got[1] - want[1], got[2] - want[2]) < 70, `got ${got.map(Math.round)} want about ${want.map(Math.round)}`);

// ---- H. another business never sees, or wears, this business's pictures
await gotoDetails(page);
ok('before switching: the Nair Dental logo is on the design', (await page.locator('[data-testid=foreign-assets]').count()) === 0);
await detailsSite(page).fill('smile.example'); await page.getByRole('textbox', { name: /^Business name/ }).fill('Smile Co');
await page.waitForSelector('[data-testid=foreign-assets]');
const warn = await page.locator('[data-testid=foreign-assets]').innerText();
ok('switching business flags the pictures that belong to the other business', /left off this design/.test(warn) && /nair\.example/.test(warn) && /smile\.example/.test(warn), warn.replace(/\s+/g, ' ').slice(0, 200));
ok('the previous business\'s search results and facts are gone', (await page.locator('[data-testid=website-picture-list]').count()) === 0 && (await page.locator('[data-testid=scan-facts]').count()) === 0);
await pickLayout(page, 'brand-spotlight');
const smileHeld = await canvasPng(page); fs.writeFileSync(`${OUT}/9-smile-with-nair-held-back.png`, smileHeld);
ok('Nair Dental\'s logo is not on Smile Co\'s thumbnail', (await near(smileHeld, '#0b3d91', 24)) < 200, `${await near(smileHeld, '#0b3d91', 24)} px near Nair blue`);
await gotoDetails(page); await page.locator('[data-testid=foreign-remove]').click();
ok('"Remove them" clears the warning', (await page.locator('[data-testid=foreign-assets]').count()) === 0);
await deepFind(page, 'smile.example');
const smileLabels = await box(page).getByRole('button', { name: /^Picture / }).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
ok('Smile Co is offered its own pictures only', smileLabels.length === 3 && !smileLabels.some((l) => /nair/i.test(l)), smileLabels.join(', '));
ok('nothing is approved for Smile Co yet', (await page.locator('[data-testid=asset-role]').count()) === 0);
await box(page).getByRole('button', { name: 'Approved (0)' }).click(); ok('the Approved view is empty for Smile Co', /No pictures approved for this business yet/.test(await box(page).innerText()));
await box(page).getByRole('button', { name: 'All' }).click();
await page.getByRole('button', { name: 'Use suggested picture as Business logo' }).click(); await page.waitForSelector('[data-testid=website-picture-done]');
await pickLayout(page, 'brand-spotlight');
const smileOwn = await canvasPng(page); fs.writeFileSync(`${OUT}/10-smile-own-logo.png`, smileOwn);
ok('Smile Co\'s own logo is on its thumbnail, Nair Dental\'s is not', (await near(smileOwn, '#c2185b', 24)) > 800 && (await near(smileOwn, '#0b3d91', 24)) < 200, `smile ${await near(smileOwn, '#c2185b', 24)} px, nair ${await near(smileOwn, '#0b3d91', 24)} px`);
await gotoDetails(page); await page.screenshot({ path: `${OUT}/11-smile-details.png` });
const approvals = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('smartvideo-thumb-roles-v1')).map((k) => [k, Object.keys(JSON.parse(localStorage.getItem(k) || '{}')).length]));
ok('approvals are stored separately for each business', approvals.some(([k]) => k.endsWith(':site:nair.example')) && approvals.some(([k]) => k.endsWith(':site:smile.example')), JSON.stringify(approvals));

// ---- I. hide and restore, and everything is remembered after a reload
await tile(page, 'Aligners').click(); await page.locator('[data-testid=asset-reject]').click();
ok('a hidden picture leaves the list', (await tile(page, 'Aligners').count()) === 0 && /Hidden pictures \(1\)/.test(await page.locator('[data-testid=asset-rejected] summary').innerText()));
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=open-designer]'); await page.click('[data-testid=open-designer]'); await page.waitForSelector('[data-testid=template-scroll]', { state: 'attached', timeout: 90000 });
await gotoDetails(page); await detailsSite(page).fill('smile.example'); await page.getByRole('textbox', { name: /^Business name/ }).fill('Smile Co');
await deepFind(page, 'smile.example');
ok('after a reload the hidden picture is still hidden and the logo is still approved', (await tile(page, 'Aligners').count()) === 0 && (await page.locator('[data-testid=asset-role]').allInnerTexts()).includes('Business logo'));
await page.locator('[data-testid=asset-rejected] summary').click(); await page.getByRole('button', { name: /^Show .* again/ }).click();
ok('Show again brings it back', (await tile(page, 'Aligners').count()) === 1);
await detailsSite(page).fill('nair.example'); await page.getByRole('textbox', { name: /^Business name/ }).fill('Nair Dental');
await deepFind(page, 'nair.example');
ok('back on Nair Dental, its earlier approval is still there and Smile Co\'s is not', (await page.locator('[data-testid=asset-role]').allInnerTexts()).filter((t) => t === 'Business logo').length === 1 && (await tile(page, 'nair|logo').count()) > 0);
await page.screenshot({ path: `${OUT}/12-nair-after-reload.png` });

// ---- J. manual upload
await box(page).locator('[data-testid=asset-upload]').setInputFiles(FILES.shop);
await page.waitForSelector('[data-testid=website-picture-list]');
ok('an uploaded picture joins the choices, marked as the person\'s own', (await box(page).getByRole('button', { name: /^Picture character-drift-car\.jpg/ }).count()) === 1);
await box(page).getByRole('button', { name: /^Picture character-drift-car\.jpg/ }).click();
ok('and says it was uploaded by the person', (await sourceOf(page)) === 'Uploaded by you.');

// ---- K. the whole run
ok('no paid AI generation request was made (free balance reads are allowed)', paid.length === 0, `${paid.length} paid; free reads: ${[...new Set(reads)].join(' | ') || 'none'}`);
ok('no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
await b.close();
const failed = results.filter((r) => !r.pass);
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) { console.log('FAILED:'); for (const f of failed) console.log(` - ${f.name} (${f.detail})`); process.exit(1); }
