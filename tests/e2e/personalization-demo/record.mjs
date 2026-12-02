/* global process, window, document, localStorage, Response */
// Records the free Personalization modal walkthrough, one clip per scene, signed out, against a running app.
//   node tests/e2e/personalization-demo/record.mjs [scene ...] [outDir | --out <dir>]
// Scenes:
//   00-landing-to-cutouts  LIVE: signed out on https://smartvid.app (override PERSONALIZE_DEMO_URL). Landing page, pick a
//                          demo, Personalize, enter a real business URL (PERSONALIZE_DEMO_BUSINESS_URL), find its assets
//                          and watch the free on-device background removal run by itself. No stubs.
//   01-find-business       STUBBED (fake data, runs against `npm run dev` on http://localhost:3100 via PERSONALIZE_DEMO_URL).
// Env: PERSONALIZE_DEMO_API_FROM (serve the app from PERSONALIZE_DEMO_URL, e.g. a local `npm run dev`, but forward its /api calls
//      to this origin, e.g. https://smartvid.app, to try unreleased app code against the real services), PERSONALIZE_DEMO_URL, PERSONALIZE_DEMO_BUSINESS_URL, PERSONALIZE_DEMO_BUSINESS_NAME, PLAYWRIGHT_MODULE (see retarget-demo/config.mjs).
// Nothing is generated, saved or sent, and generate/recast/remove-branding are never clicked (the shared `glide`
// helper refuses them). The remaining scenes (video choice, personalize, preview and render, advanced editing) are
// listed in docs/video-audit/personalization-video-plan.md.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { launch, createRecorder, glide, point, caption, sleep } from '../retarget-demo/lib.mjs';

const LIVE_URL = process.env.PERSONALIZE_DEMO_URL || 'https://smartvid.app';
const DEV_URL = process.env.PERSONALIZE_DEMO_URL || 'http://localhost:3100';
// Tracking parameters (gclid and friends) are dropped: they add nothing to what the page shows.
const BUSINESS_URL = process.env.PERSONALIZE_DEMO_BUSINESS_URL || 'https://www.kreindler.com/practices/inflight-personal-injury';
const BUSINESS_NAME = process.env.PERSONALIZE_DEMO_BUSINESS_NAME || '';
const argv = process.argv.slice(2);
// Output directory: `--out <dir>` / `--out=<dir>` always wins, even if the path contains a scene word. Otherwise any
// positional argument that looks like a path (contains a slash or starts with a dot) is the output directory, and a bare
// word that is not a scene name is too (`recordings`).
let explicitOut = null;
const args = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--out') explicitOut = argv[++i];
  else if (argv[i].startsWith('--out=')) explicitOut = argv[i].slice(6);
  else args.push(argv[i]);
}
const looksLikePath = (a) => a.includes('/') || a.startsWith('.');
const isScene = (a) => !looksLikePath(a) && (/^\d\d(-|$)/.test(a) || ['landing', 'cutouts', 'find-business'].some((k) => a.includes(k)));
const out = explicitOut || args.find((a) => !isScene(a)) || path.join(os.tmpdir(), 'personalization-demo');
const only = args.filter(isScene);
fs.mkdirSync(out, { recursive: true });

// Caption at the top of the screen so it never covers the modal's lower half.
const say = async (page, text) => {
  await caption(page, text);
  await page.evaluate(() => { const el = document.getElementById('__cap'); if (el) { el.style.bottom = 'auto'; el.style.top = '14px'; el.style.fontSize = '24px'; } }).catch(() => {});
};

// Fake business and responses, shaped like the real services (see tests/e2e/guide-targets/lead-finder.json).
const STUB = () => {
  const J = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } });
  const art = '/landing-art/pa-bistro/';
  const url = 'https://bellacucina.example.com';
  const kinds = [['logo.webp', 'logo', 'logo'], ['avatar.webp', 'person', 'person'], ['hero.webp', 'storefront', 'brand'], ['poster.webp', 'product', 'products']];
  const research = { canonicalUrl: url, finalUrl: url, reachable: true, title: 'Bella Cucina Bistro', description: 'Handmade pasta and wood-fired pizza.', logoUrl: `${art}logo.webp`,
    socialLinks: { facebook: 'https://facebook.com/bellacucina', instagram: 'https://instagram.com/bellacucina', linkedin: 'https://linkedin.com/company/bellacucina', youtube: 'https://youtube.com/@bellacucina', tiktok: 'https://tiktok.com/@bellacucina' },
    jsonLd: [], openGraph: {}, twitterCard: {}, contactInfo: { phones: ['+1 954-555-0142'], emails: ['hello@bellacucina.example.com'], addresses: [] } };
  const assets = kinds.map(([f, category, section], i) => ({ id: `da${i}`, sourceUrl: art + f, previewUrl: art + f, sourceType: 'WEBSITE', category, selected: true, recommended: true, rejected: false, assignedSection: section, autoAssigned: true, bgOptOut: true }));
  const real = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    const s = String((u && u.url) || u);
    if (s.includes('/api/personalization/research-business')) return J({ research });
    if (s.includes('/api/personalization/discover-assets')) return J({ status: 'complete', providerUsed: 'WEBSITE', discoveredAssets: assets });
    if (s.includes('/api/personalization/') || s.includes('/api/demo/')) return J({}, 404);
    return real(u, o);
  };
};

const openModal = async (page) => {
  const BASE = DEV_URL;
  await page.goto(`${BASE}/#/image`, { waitUntil: 'domcontentloaded' });
  await sleep(5000);
  const skip = page.getByRole('button', { name: /skip for now/i });
  if (await skip.isVisible().catch(() => false)) { await skip.click(); await sleep(600); }
  await glide(page, page.getByRole('button', { name: /^personalize/i }));
  // The first open compiles the modal on a dev server, so allow time.
  await page.locator('#personalize-title').waitFor({ state: 'visible', timeout: 90000 });
  await sleep(1200);
};


const liveScene = async (page, shot) => {
  const apiFrom = process.env.PERSONALIZE_DEMO_API_FROM;
  if (apiFrom) {
    await page.context().route(/\/api\//, async (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== new URL(LIVE_URL).origin) return route.continue();
      const r = await route.fetch({ url: `${apiFrom}${u.pathname}${u.search}` });
      return route.fulfill({ response: r });
    });
  }
  await page.goto(LIVE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(5000);
  await say(page, 'Start on the landing page and find a demo video you like.');
  const cta = page.locator('[data-mmx-cta="personalize"]').first();
  // The demo cards load as the page is scrolled, so scroll the way a visitor would until they appear.
  await page.mouse.move(960, 600);
  for (let i = 0; i < 45 && !(await cta.count()); i++) { await page.mouse.wheel(0, 700); await sleep(600); }
  await cta.scrollIntoViewIfNeeded();
  await sleep(1500);
  const card = cta.locator('xpath=ancestor::*[self::article or self::div][.//video or .//img][1]');
  await card.hover().catch(() => {});
  await sleep(2500);
  await shot('landing-demo');
  await say(page, 'Press Personalize This Demo to open the personalization modal.');
  await glide(page, cta);
  // A dev server compiles the modal on its first open, which can take a while.
  await page.locator('#personalize-title').waitFor({ state: 'visible', timeout: 180000 });
  await sleep(1500);
  await shot('modal-open');
  await say(page, 'Step 1: paste the business website. Free: nothing is generated and nothing is charged.');
  if (BUSINESS_NAME) { await glide(page, page.getByPlaceholder(/your business name/i)); await page.keyboard.type(BUSINESS_NAME, { delay: 60 }); }
  await glide(page, page.getByPlaceholder(/yourbusiness\.com/i));
  await page.keyboard.type(BUSINESS_URL, { delay: 25 });
  await sleep(800);
  await glide(page, page.getByRole('button', { name: /find business assets|find my brand/i }));
  await say(page, 'We read the public page for the logo, photos and branding. Free.');
  await page.getByText(/what we found/i).waitFor({ state: 'visible', timeout: 120000 });
  await sleep(1500);
  await shot('found');
  await say(page, 'Social media found, and background removal starts by itself. No AI credits.');
  const root = page.locator('#remix-personalization-root');
  const scrollModal = (frac) => page.evaluate((f) => {
    const el = [...document.querySelectorAll('#remix-personalization-root *')].find((e) => e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible');
    if (el) el.scrollTo({ top: el.scrollHeight * f, behavior: 'smooth' });
  }, frac);
  await sleep(2500);
  await scrollModal(0.55);
  // The cutouts run on their own once the assets are found. Do not swallow a timeout: if the counter never appears
  // or never finishes, this scene must fail rather than caption something that did not happen.
  const busy = root.getByText(/removing backgrounds? \d+\/\d+/i).first();
  await busy.waitFor({ state: 'visible', timeout: 90000 });
  await shot('cutting-out');
  await sleep(6000);
  await busy.waitFor({ state: 'hidden', timeout: 240000 });
  await sleep(2000);
  // Count what actually came out. A tile that has a background-removed version shows an "Original" toggle
  // (aria-label "Show original"); "Transparent" means it already had no background; "Unsupported" is a format it skips.
  const cut = await root.locator('button[aria-label="Show original"], button[aria-label="Show cutout"]').count();
  const tiles = await root.getByText(/^(original|cutout|transparent|unsupported|retry bg)$/i).count();
  console.log(`  cutouts: ${cut} images cut out, ${tiles} tiles labelled`);
  if (!cut) throw new Error('background removal finished but no image has a cutout; do not caption it as done');
  await say(page, `Backgrounds removed on your device: ${cut} images cut out automatically.`);
  await shot('cutouts-done');
  await sleep(4000);
};

const scenes = {
  '00-landing-to-cutouts': { fn: liveScene, init: () => { try { localStorage.setItem('smartvideo.bgRemoval.consent', 'granted'); } catch { /* ignore */ } } },
  '01-find-business': { stub: true, fn: async (page, shot) => {
    await openModal(page);
    await say(page, 'Step 1: find the business and its brand. Free: nothing is generated, nothing is charged.');
    await point(page, page.getByText(/search for a business/i), { pause: 1500 });
    await glide(page, page.getByPlaceholder(/your business name/i));
    await page.keyboard.type('Bella Cucina Bistro', { delay: 70 });
    await glide(page, page.getByPlaceholder(/yourbusiness\.com/i));
    await page.keyboard.type('https://bellacucina.example.com', { delay: 55 });
    await sleep(600);
    await glide(page, page.getByRole('button', { name: /find business assets|find my brand/i }));
    await page.getByText(/social media found/i).waitFor({ state: 'visible', timeout: 30000 });
    await say(page, 'Social media found, for free: Facebook, Instagram, LinkedIn, YouTube and TikTok.');
    await point(page, page.locator('[data-testid="pz-found-social"]'), { pause: 3500 });
    await shot('social');
    await say(page, 'Everything we find lands in an asset grid. Drag each image where it belongs.');
    await sleep(3500);
    await shot('assets');
  } },
};

const browser = await launch();
const rec = createRecorder({ browser, dir: out, out });
for (const [name, def] of Object.entries(scenes)) {
  if (only.length && !only.some((o) => name.includes(o))) continue;
  console.log(`recording ${name}`);
  const ok = await rec.runScene(name, false, def.fn, { init: def.stub ? STUB : def.init });
  console.log(ok ? `  ok` : `  FAILED: ${rec.results[`${name}Error`]}`);
}
await browser.close();
fs.mkdirSync(path.join(out, 'clips'), { recursive: true });
for (const s of rec.scenes) {
  const mp4 = path.join(out, 'clips', `${s.name}.mp4`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', s.video, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', mp4]);
  console.log(`  clip: ${mp4}`);
}
process.exit(rec.scenes.every((s) => s.ok) ? 0 : 1);
