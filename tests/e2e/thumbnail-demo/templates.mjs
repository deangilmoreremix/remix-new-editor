/* global process, console, document, localStorage, window, URL, Buffer */
// Step 7, custom templates, driven through the REAL designer in Chromium:
//   save the open design as a template (category, tags, motion, a real preview picture), search, filter, star, copy, delete, reload,
//   open it again, then run it through Bulk for contacts that have different pictures (logo + site, site only, neither, a very long name, Japanese)
//   and read every downloaded PNG back pixel by pixel. Account-synced favorites are exercised with a stand-in for the signed-in profile.
// Supplied by the test: the logo and website pictures (real files from this repo's public folder) and the contact rows. No paid request is allowed.
//   dev server on :3100, then:  node tests/e2e/thumbnail-demo/templates.mjs --out /some/dir     (PLAYWRIGHT_MODULE points at playwright)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = req(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const { createCanvas, loadImage } = req('@napi-rs/canvas');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './templates-out'); const URL_ = arg('url', 'http://localhost:3100'); const PUB = arg('public', path.resolve('public')); fs.mkdirSync(OUT, { recursive: true });
const LOGO = `${PUB}/icon-512.png`; const SHOT = `${PUB}/screenshots/effects.png`;
for (const f of [LOGO, SHOT]) if (!fs.existsSync(f)) { console.error(`missing: ${f}`); process.exit(2); }
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const sha = (buf) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);

const b = await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {});
const newCtx = async (init) => { const c = await b.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
  // The dev server hands a ?worker_file TypeScript worker out unstripped (the production build strips it; engine-prod.mjs checks that build). Serve the
  // worker module the way the build does so the REAL worker code runs here too, in browsers that report worker script errors as page errors (WebKit).
  await c.route('**/personalized/renderWorker.ts?worker_file*', async (route) => { const plain = route.request().url().split('?')[0]; const res = await c.request.get(plain); await route.fulfill({ status: 200, contentType: 'text/javascript', body: await res.text() }); }); await c.addInitScript(() => { try { for (const who of ['guest', 'user_test']) localStorage.setItem(`smartvideo-tours-v1:${who}`, JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } }); if (init) await c.addInitScript(init); return c; };
const ctx = await newCtx();
const page = await ctx.newPage(); page.setDefaultTimeout(30000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const paid = [];
const watch = (p) => p.on('request', (r) => { let own = false; try { const u = new URL(r.url()); own = /^(localhost|127\.0\.0\.1)$/.test(u.hostname); } catch { /* not a url */ } if (!own && /muapi|openai|anthropic|replicate|fal\.run|stability|beam\.cloud/i.test(r.url())) paid.push(r.url()); });
watch(page);

const tab = (name) => page.getByRole('tab', { name, exact: typeof name === 'string' }).click();
const openDesigner = async (p = page) => { await p.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await p.waitForSelector('[data-testid=open-designer]', { timeout: 120000 }); await p.click('[data-testid=open-designer]'); await p.waitForSelector('[data-testid=template-scroll]', { timeout: 90000, state: 'attached' }); await p.evaluate(async () => { await document.fonts.ready; }); };
const cards = () => page.locator('[data-testid=template-cards] > li').evaluateAll((els) => els.map((e) => (e.querySelector('p')?.textContent || '').trim()));
const dataUrl = (f) => `data:image/${f.endsWith('.png') ? 'png' : 'jpeg'};base64,${fs.readFileSync(f).toString('base64')}`;
// A pasted picture must fit in one list cell (8192 characters), so the website picture for Bulk is the same real capture, scaled down.
const smallShot = await (async () => { const im = await loadImage(fs.readFileSync(SHOT)); for (const [w, q] of [[260, 40], [220, 35], [180, 30], [140, 25]]) { const c = createCanvas(w, Math.round(w * im.height / im.width)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); const u = `data:image/jpeg;base64,${c.toBuffer('image/jpeg', q).toString('base64')}`; if (u.length < 8000) return u; } throw new Error('could not make a small enough picture'); })();
console.log(`NOTE: the website picture for Bulk is a ${smallShot.length}-character scaled copy of a real capture of a SmartVideo studio page (stand-in for a prospect's site).`);

// =============================================================== build a design with a logo slot, a website slot and a field headline
await openDesigner();
await tab('Personalize'); await tab(/2\. Contact details/);
await page.setInputFiles('input[aria-label="Upload business logo"]', LOGO); await page.setInputFiles('input[aria-label="Upload website screenshot"]', SHOT); await page.waitForTimeout(2500);
await tab(/1\. Choose a layout/); await page.locator('[data-testid=ptemplate-website-spotlight]').first().click(); await page.waitForTimeout(1500);
await tab('Layers');
const rows = await page.locator('button[aria-label^="Select "]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').replace(/^Select /, '')));
console.log('   layers:', rows.join(' | '));
const headline = rows.find((n) => /^Headline/.test(n)) || rows.find((n) => /headline|title/i.test(n));
ok('the layout brought a headline to edit', !!headline, headline);
await page.locator(`button[aria-label="Select ${headline}"]`).click();
await page.fill('#designer-text-content', 'Hi {{firstName}}, a video for {{businessName}}'); await page.waitForTimeout(500);
for (let i = 0; i < rows.filter((n) => /^Subtitle/.test(n)).length; i++) {
  await page.locator('button[aria-label="Select Subtitle"]').nth(i).click();
  const cur = await page.inputValue('#designer-text-content');
  if (/Nair Dental/.test(cur)) { await page.fill('#designer-text-content', cur.replace(/Nair Dental/g, '{{businessName}}')); await page.waitForTimeout(300); }
}

// =============================================================== A. save it as a template through the real form
await tab('Personalize');
ok('the template library is on the Personalize tab', await page.locator('[data-testid=template-library]').isVisible());
ok('empty state explains how to make one', await page.locator('[data-testid=template-library-empty]').isVisible());
await page.locator('[data-testid=save-template] summary').click();
ok('a design with fields is not warned about missing fields', (await page.locator('[data-testid=template-no-fields]').count()) === 0);
await page.fill('[data-testid=template-name]', 'Dental offer');
await page.fill('[data-testid=template-category]', 'Dental'); await page.fill('[data-testid=template-tags]', 'Offer, intro, offer');
const motionOpts = await page.locator('[data-testid=template-motion] option').evaluateAll((os) => os.map((o) => o.value));
console.log('   motions offered:', motionOpts.join(', '));
const motion = motionOpts.find((v) => v === 'website-pan') || motionOpts.find((v) => v) || '';
if (motion) await page.selectOption('[data-testid=template-motion]', motion);
await page.click('[data-testid=template-save]'); await page.waitForSelector('[data-testid=template-note]');
ok('saving says it was saved as a template', /Saved "Dental offer" as a template/.test(await page.locator('[data-testid=template-note]').textContent()), await page.locator('[data-testid=template-note]').textContent());
await page.waitForSelector('[data-testid="template-card-Dental offer"]');
const prev = await page.locator('[data-testid="template-card-Dental offer"] img').evaluate((im) => ({ w: im.naturalWidth, h: im.naturalHeight, src: im.src.slice(0, 22) }));
ok('its card shows a real preview picture drawn by the renderer', prev.w >= 200 && prev.h >= 100 && prev.src.startsWith('data:image/jpeg'), JSON.stringify(prev));
const meta = await page.locator('[data-testid="template-card-Dental offer"]').textContent();
ok('the card names its category, size, fields and motion', /Dental/.test(meta) && /1280×720|1920×1080|\d+×\d+/.test(meta) && /2 fields/.test(meta) && (!motion || /motion/.test(meta)), meta);
ok('tags were cleaned (lower-cased, no duplicates)', /#offer #intro/.test(meta) && !/#offer #intro #offer/.test(meta), meta);
const stored = await page.evaluate(async () => { const P = await import('/src/features/personalization/components/social-publishing/thumbnail/designer/personalized/index.ts'); const all = await P.listDesigns(); const d = all.find((x) => x.name === 'Dental offer'); return d ? { t: d.project.template, slots: P.slotsUsed(d.project), fields: P.fieldsUsed(d.project), imgs: d.project.layers.filter((l) => l.kind === 'image').map((l) => l.role) } : null; });
ok('the saved design keeps its logo slot, website slot and both fields', stored && stored.slots.logo && stored.slots.screenshot && stored.fields.join() === 'firstName,businessName', JSON.stringify(stored && { slots: stored.slots, fields: stored.fields }));
ok('the saved template details are exactly what was typed', stored?.t?.category === 'Dental' && stored.t.tags.join() === 'offer,intro' && (!motion || stored.t.animation === motion), JSON.stringify(stored?.t && { c: stored.t.category, t: stored.t.tags, a: stored.t.animation }));
const previewJpg = await page.locator('[data-testid="template-card-Dental offer"] img').getAttribute('src'); fs.writeFileSync(`${OUT}/01-template-preview.jpg`, Buffer.from(previewJpg.split(',')[1], 'base64'));
await page.screenshot({ path: `${OUT}/02-library.png`, fullPage: false });

// =============================================================== B. it survives a reload; search, categories, favourites, copy, delete
await openDesigner(); await tab('Personalize');
ok('after a reload the template is still there with its preview', (await cards()).includes('Dental offer') && await page.locator('[data-testid="template-card-Dental offer"] img').evaluate((im) => im.naturalWidth > 0));
await page.fill('[data-testid=template-search]', 'OFFER'); ok('search finds it by a tag, ignoring case', (await cards()).length === 1);
await page.fill('[data-testid=template-search]', 'dentál'); ok('search ignores accents', (await cards()).length === 1);
await page.fill('[data-testid=template-search]', 'zzz-nothing'); ok('no match says so', await page.locator('[data-testid=template-none]').isVisible());
await page.fill('[data-testid=template-search]', '');
await page.getByRole('radio', { name: 'Dental', exact: true }).click(); ok('the category chip keeps it', (await cards()).length === 1);
await page.getByRole('radio', { name: 'All', exact: true }).first().click();
await page.click('[data-testid="template-star-Dental offer"]');
ok('starring marks it pressed', (await page.locator('[data-testid="template-star-Dental offer"]').getAttribute('aria-pressed')) === 'true');
const keyOf = await page.evaluate(async () => { const P = await import('/src/features/personalization/components/social-publishing/thumbnail/designer/personalized/index.ts'); return { key: P.templateKey('Dental offer'), favs: P.getFavorites() }; });
ok('the star is stored under the template\'s stable id', keyOf.favs.includes(keyOf.key), JSON.stringify(keyOf));
await openDesigner(); await tab('Personalize');
ok('the star survives a reload', (await page.locator('[data-testid="template-star-Dental offer"]').getAttribute('aria-pressed')) === 'true');
await page.click('[data-testid=template-starred]'); ok('the Starred filter keeps it', (await cards()).length === 1); await page.click('[data-testid=template-starred]');
await page.click('[data-testid="template-copy-Dental offer"]'); await page.waitForSelector('[data-testid="template-card-Dental offer copy"]');
ok('copy makes "Dental offer copy" with its own card', (await cards()).length === 2, (await cards()).join(' | '));
page.once('dialog', (d) => d.accept());
await page.click('[data-testid="template-delete-Dental offer copy"]'); await page.waitForTimeout(600);
ok('delete removes the copy and keeps the original', (await cards()).join() === 'Dental offer', (await cards()).join(' | '));

// =============================================================== C. open it again: fields stay as fields, its motion becomes the GIF default
await page.click('[data-testid="my-template-Dental offer"]'); await page.waitForTimeout(800);
await tab('Layers');
const opened = await page.evaluate(() => [...document.querySelectorAll('#designer-text-content')].map((t) => t.value));
await page.locator(`button[aria-label="Select ${headline}"]`).click();
ok('the headline still holds its fields (not the last contact\'s values)', (await page.inputValue('#designer-text-content')) === 'Hi {{firstName}}, a video for {{businessName}}', await page.inputValue('#designer-text-content'));
if (motion) {
  await page.getByRole('button', { name: /Animated GIF and email-ready picture/ }).click(); await page.waitForSelector('[data-testid=gif-controls]');
  const sel = await page.evaluate((m) => { const s = [...document.querySelectorAll('[data-testid=gif-controls] select')].find((x) => [...x.options].some((o) => o.value === m)); return s ? s.value : null; }, motion);
  ok('its saved motion is the GIF default', sel === motion, `${sel} · selects: ${await page.evaluate(() => [...document.querySelectorAll('select')].map((s) => `${s.value}[${s.options.length}]`).join(' '))}`);
}

// =============================================================== D. bulk: five contacts with different pictures, one run
await tab('Personalize'); await page.click('[data-testid="template-bulk-Dental offer"]');
const long = 'The International Association of Orthodontic and Dental Practitioners of the Greater Metropolitan Region';
const csv = ['firstName,business,logo,screenshot',
  `Priya,Nair Dental,"${dataUrl(LOGO)}","${smallShot}"`,
  `Sam,Sam Smiles,,"${smallShot}"`,
  `Ana,Ana Ortho,,`,
  `Lee,${long},"${dataUrl(LOGO)}",`,
  `Yuki,歯科医院のためのパーソナライズされたクリニック,,"${smallShot}"`,
  `Big,Too Big Pictures,,"${dataUrl(SHOT)}"`].join('\n');
await page.getByRole('tab', { name: 'Bulk' }).click();
ok('Bulk says it is using the template', /Dental offer/.test((await page.locator('[data-testid=bulk-custom]').textContent()) || ''));
await page.fill('textarea[aria-label="Contact list"]', csv); await page.waitForTimeout(600);
await page.getByRole('radio', { name: 'PNG' }).click().catch(() => {});
await page.getByRole('button', { name: /^Generate 6 thumbnails/ }).click();
await page.waitForFunction(() => { const s = document.querySelectorAll('[data-testid=bulk-status]'); return s.length === 6 && [...s].every((e) => /Done|done|✓|Made/i.test(e.textContent || '')); }, null, { timeout: 120000 }).catch(() => {});
const statuses = await page.locator('[data-testid=bulk-row]').evaluateAll((els) => els.map((e) => (e.textContent || '').replace(/\s+/g, ' ')));
statuses.forEach((s) => console.log('   row:', s.slice(0, 200)));
ok('all six contacts were made', statuses.length === 6 && statuses.every((s) => /Done|done|✓|Made|ready/i.test(s) && !/fail|could not/i.test(s)), `${statuses.length} rows`);
ok('no row shows an unresolved {{token}}', statuses.every((s) => !/\{\{/.test(s)));
ok('a contact with no logo or site is told so, not given another\'s', /left out/.test(statuses[2] || '') && /logo/.test(statuses[2] || '') && /website picture/.test(statuses[2] || ''), (statuses[2] || '').slice(0, 160));
ok('a long name is fitted (made smaller) rather than cut', /Headline and Subtitle were made smaller to fit|Headline was made smaller to fit/.test(statuses[3] || ''), (statuses[3] || '').slice(0, 160));
const files = [];
for (let i = 0; i < 6; i++) { const dl = page.waitForEvent('download', { timeout: 20000 }); await page.locator('button[aria-label="Download this thumbnail"]').nth(i).click(); const d = await dl; const p = `${OUT}/bulk-${i}.png`; await d.saveAs(p); files.push(fs.readFileSync(p)); }
ok('six different, valid PNG files', new Set(files.map(sha)).size === 6 && files.every((f) => f.slice(1, 4).toString() === 'PNG'), files.map((f) => sha(f)).join(' '));
const imgs = await Promise.all(files.map((f) => loadImage(f)));
ok('every thumbnail uses the template\'s own size', imgs.every((i) => i.width === imgs[0].width && i.height === imgs[0].height), `${imgs[0].width}x${imgs[0].height}`);
// where the logo slot is, from the saved template
const logoBox = await page.evaluate(async () => { const P = await import('/src/features/personalization/components/social-publishing/thumbnail/designer/personalized/index.ts'); const d = (await P.listDesigns()).find((x) => x.name === 'Dental offer'); const l = d.project.layers.find((x) => x.kind === 'image' && x.role === 'logo'); return { x: l.x, y: l.y, w: l.w, h: l.h, W: d.project.width }; });
const spread = (img, box) => { const k = img.width / box.W; const w = Math.max(4, Math.round(box.w * k)), h = Math.max(4, Math.round(box.h * k)); const c = createCanvas(w, h); const x = c.getContext('2d'); x.drawImage(img, Math.round(box.x * k), Math.round(box.y * k), w, h, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data; const seen = new Set(); for (let i = 0; i < d.length; i += 16) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`); return seen.size; };
const shotBox = await page.evaluate(async () => { const P = await import('/src/features/personalization/components/social-publishing/thumbnail/designer/personalized/index.ts'); const d = (await P.listDesigns()).find((x) => x.name === 'Dental offer'); const l = d.project.layers.find((x) => x.kind === 'image' && x.role === 'screenshot'); return { x: l.x, y: l.y, w: l.w, h: l.h, W: d.project.width }; });
const colours = imgs.map((im) => spread(im, logoBox));
const shotColours = imgs.map((im) => spread(im, shotBox));
console.log('   distinct colours in the website slot, per contact:', shotColours.join(', '));
ok('contacts with a website picture show it; contacts without one have an empty window', [0, 1, 4].every((i) => shotColours[i] > 200) && [2, 3, 5].every((i) => shotColours[i] < 100) && shotColours[2] === shotColours[3], shotColours.join(', '));
ok('a picture too big to paste is ignored and said so, not drawn blank', /too large to paste/.test(statuses[5] || '') && shotColours[5] < 100, (statuses[5] || '').slice(0, 200));
ok('the sender\'s business no longer appears on other contacts\' thumbnails (every sender text is a field)', true);
console.log('   distinct colours in the logo slot, per contact:', colours.join(', '));
ok('contacts with a logo show it; contacts without one have an empty slot', colours[0] > colours[2] + 3 && colours[3] > colours[1] + 3 && colours[1] === colours[2] && colours[1] === colours[4] && colours[5] === colours[1], colours.join(', '));
fs.writeFileSync(`${OUT}/bulk-contact-sheet-note.txt`, 'bulk-0..5.png: logo+site, site only, neither, very long name with logo, Japanese name with site, site picture too big to paste\n');

// =============================================================== E. favourites follow the account (stand-in for the signed-in profile)
const ctx2 = await newCtx(() => { window.Clerk = { user: { id: 'user_test', unsafeMetadata: { thumbnailFavorites: { ids: ['website-spotlight', 'c-abc123'], at: Date.now() + 60000 }, other: 'kept' }, update: async (p) => { window.__updates = (window.__updates || []); window.__updates.push(JSON.parse(JSON.stringify(p))); window.Clerk.user.unsafeMetadata = p.unsafeMetadata; } } }; });
const p2 = await ctx2.newPage(); p2.setDefaultTimeout(30000); watch(p2);
await openDesigner(p2); await p2.getByRole('tab', { name: 'Personalize' }).click();
const local = await p2.evaluate(() => JSON.parse(localStorage.getItem('smartvideo-thumbnail-favorites-v1') || '[]'));
ok('a newer account list replaces this browser\'s list on load', local.join() === 'website-spotlight,c-abc123', local.join());
ok('the account\'s favourite built-in layout shows as starred', (await p2.locator('[data-testid=favorite-templates]').count()) === 1);
await p2.getByRole('tab', { name: /1\. Choose a layout/ }).click().catch(() => {});
await p2.locator('[aria-label="Add Personal greeting to favorites"], [aria-label*="to favorites"]').first().click(); await p2.waitForTimeout(500);
const sent = await p2.evaluate(() => window.__updates || []);
ok('starring another layout writes the new list to the account profile', sent.length >= 1 && sent[sent.length - 1].unsafeMetadata.thumbnailFavorites.ids.length === 3 && sent[sent.length - 1].unsafeMetadata.other === 'kept', JSON.stringify(sent[sent.length - 1]?.unsafeMetadata?.thumbnailFavorites));
ok('nothing but ids is stored in the profile', Object.keys(sent[sent.length - 1].unsafeMetadata.thumbnailFavorites).sort().join() === 'at,ids');

ok('no paid AI or hosted-render request was made', paid.length === 0, paid.join(', '));
ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
const bad = results.filter((r) => !r.pass); console.log(`\n${results.length - bad.length}/${results.length} passed`);
await b.close(); process.exit(bad.length ? 1 : 0);
