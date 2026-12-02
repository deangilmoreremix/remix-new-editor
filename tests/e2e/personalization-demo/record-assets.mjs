/* global process, document, localStorage */
// Screen footage for the personalization video (scene-plan chapters 02, 05, 07, 08), signed out, against production.
//   node tests/e2e/personalization-demo/record-assets.mjs [scene ...] --out <dir>
// Uses the fake "Bella Cucina Bistro" business from stub.mjs, so no real business is shown. Never clicks Generate, Recast,
// Remove branding, Save business, Publish or Create follow-up (glide refuses the first; the rest are simply never targeted).
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { STUB } from './stub.mjs';
import { launch, createRecorder, glide, point, caption, sleep } from '../retarget-demo/lib.mjs';

const BASE = process.env.PERSONALIZE_DEMO_URL || 'https://smartvid.app';
const argv = process.argv.slice(2);
const oi = argv.indexOf('--out');
if (oi >= 0 && !argv[oi + 1]) throw new Error('--out needs a directory');
const out = oi >= 0 ? argv[oi + 1] : '/tmp/personalization-assets';
const only = oi >= 0 ? argv.filter((a, i) => i !== oi && i !== oi + 1) : argv.slice();
fs.mkdirSync(out, { recursive: true });

const say = async (page, text) => {
  await caption(page, text);
  await page.evaluate(() => { const el = document.getElementById('__cap'); if (el) { el.style.bottom = 'auto'; el.style.top = '14px'; el.style.fontSize = '24px'; } }).catch(() => {});
};
const soft = async (label, fn) => { try { await fn(); } catch (e) { console.log(`  skipped "${label}": ${String(e).slice(0, 90)}`); } };
const root = (page) => page.locator('#remix-personalization-root');

const openStudio = async (page, hash = '#/image') => {
  await page.goto(`${BASE}/${hash}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(7000);
  const skip = page.getByRole('button', { name: /skip for now/i });
  if (await skip.isVisible().catch(() => false)) { await skip.click(); await sleep(600); }
};
const openModal = async (page) => {
  await glide(page, page.getByRole('button', { name: /^personalize/i }));
  await page.locator('#personalize-title').waitFor({ state: 'visible', timeout: 90000 });
  await sleep(1500);
};
const findBusiness = async (page) => {
  await glide(page, page.getByPlaceholder(/your business name/i));
  await page.keyboard.type('Bella Cucina Bistro', { delay: 50 });
  await glide(page, page.getByPlaceholder(/yourbusiness\.com/i));
  await page.keyboard.type('https://bellacucina.example.com', { delay: 40 });
  await glide(page, root(page).getByRole('button', { name: /find business assets|find my brand/i }));
  await page.getByText(/what we found/i).waitFor({ state: 'visible', timeout: 60000 });
  await sleep(1500);
};
const next = async (page) => { await glide(page, root(page).getByRole('button', { name: /^continue/i })); await sleep(2500); };


const toAdvanced = async (page) => {
  await openStudio(page); await openModal(page);
  await soft('find', () => findBusiness(page));
  await glide(page, root(page).getByRole('button', { name: /advanced editing/i }));
  await sleep(3000);
};
const tab = (page, re) => root(page).locator('button, [role="tab"]').filter({ hasText: re }).first();
const tabAt = async (page, re, text, pause = 4500) => {
  await soft(String(re), async () => { await glide(page, tab(page, re)); await say(page, text); await sleep(pause); });
};

const scenes = {
  '02-modes': async (page, shot) => {
    await openStudio(page);
    await say(page, 'Every studio has a Personalize button next to Generate.');
    await point(page, page.getByRole('button', { name: /^personalize/i }), { pause: 3500 });
    await shot('toolbar');
    await openModal(page);
    await say(page, 'Simple Mode: four steps, one after another.');
    await point(page, page.getByText(/find your business/i).first(), { pause: 3500 });
    await shot('simple');
    await say(page, 'Switch to Advanced Editing any time.');
    await glide(page, root(page).getByRole('button', { name: /advanced editing/i }));
    await sleep(4000);
    await shot('advanced');
    for (const t of await root(page).getByRole('tab').all()) { await soft('tab', async () => { await t.click(); await sleep(1500); }); }
    await sleep(2500);
  },
  '05-video': async (page, shot) => {
    await openStudio(page); await openModal(page);
    await soft('find', () => findBusiness(page));
    await next(page);
    await say(page, 'Step 2: choose a video. Four sources.');
    await sleep(3500); await shot('step2');
    for (const [label, say2] of [[/ai demos/i, 'AI Demos: a ready-made library. Browsing is free.'], [/motion studio/i, 'Motion Studio templates. Free to browse.'], [/^upload/i, 'Upload your own video. It stays in your browser.']]) {
      await soft(String(label), async () => { await glide(page, root(page).getByRole('tab', { name: label })); await say(page, say2); await sleep(5000); await shot(`tab-${String(label).replace(/\W/g, '')}`); });
    }
  },
  '07-personalize': async (page, shot) => {
    await openStudio(page); await openModal(page);
    await soft('find', () => findBusiness(page));
    await next(page); await next(page);
    await say(page, 'Step 3: personalize automatically. Free.');
    await sleep(3500); await shot('step3');
    await soft('scroll', async () => { for (const f of [0.3, 0.6, 1]) { await page.evaluate((fr) => { const el = [...document.querySelectorAll('#remix-personalization-root *')].find((e) => e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible'); if (el) el.scrollTo({ top: el.scrollHeight * fr, behavior: 'smooth' }); }, f); await sleep(3500); } });
    await soft('suggest', async () => { await glide(page, root(page).getByRole('button', { name: /suggest wording/i })); await sleep(3500); await shot('suggest'); });
  },
  '09-advanced': async (page, shot) => {
    await toAdvanced(page);
    await tabAt(page, /^\s*(!|\d)?\s*Client/i, 'Advanced Editing: the Client tab. Find my brand again, for me, my business or a client.');
    await soft('toggle', async () => { for (const re of [/^my business$/i, /^client$/i, /^me$/i]) { await glide(page, root(page).getByRole('button', { name: re })); await sleep(1800); } });
    await shot('client');
    await tabAt(page, /Assets/i, 'Assets: six cards. Drag an image between cards, set a primary.', 7000);
    await shot('assets');
    await soft('scroll', async () => { await page.evaluate(() => { const el = [...document.querySelectorAll('#remix-personalization-root *')].find((e) => e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible'); if (el) el.scrollTo({ top: el.scrollHeight * 0.6, behavior: 'smooth' }); }); await sleep(4000); });
  },
  '10-create': async (page, shot) => {
    await toAdvanced(page);
    await tabAt(page, /Overlays & Create/i, 'Create: the overlay editor with a live preview.', 5000);
    await shot('create');
    await soft('scroll', async () => { await page.evaluate(() => { const el = [...document.querySelectorAll('#remix-personalization-root *')].find((e) => e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible'); if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); }); await sleep(3500); });
    await say(page, 'Output and engine: Create without AI is free. Generate with AI uses credits. We only point.');
    await soft('free', () => point(page, root(page).getByText(/create without ai|render branded video/i), { pause: 3500 }));
    await soft('ai', () => point(page, root(page).getByText(/generate with ai/i), { pause: 3500 }));
    await shot('output-engine');
  },
  '11-share': async (page, shot) => {
    await toAdvanced(page);
    await tabAt(page, /Overlays & Create/i, 'Download, email links and publishing live after the render.', 4000);
    await soft('email', async () => { await glide(page, tab(page, /^\s*email/i)); await sleep(4000); await shot('email'); });
    await soft('publish', () => point(page, root(page).getByText(/publish|connected accounts/i), { pause: 3500 }));
    await shot('publish');
  },
  '13-ai': async (page, shot) => {
    await toAdvanced(page);
    await tabAt(page, /Full Body Recast/i, 'Recast is AI. It is labeled and shows its credit note. We do not run it.', 6000);
    await shot('recast');
    await soft('remove-branding', () => point(page, root(page).getByText(/remove branding/i), { pause: 3500 }));
    await tabAt(page, /Overlays & Create/i, 'Generate with AI is labeled too. Only press it when you need new imagery.', 3000);
    await soft('analyze', () => point(page, root(page).getByText(/analyze with vision/i), { pause: 3500 }));
    await soft('gen', () => point(page, root(page).getByText(/generate with ai/i), { pause: 3500 }));
    await shot('ai-buttons');
  },
  '03-hub': async (page, shot) => {
    await page.goto(`${BASE}/studios/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(6000);
    await say(page, 'Every studio has a captioned walkthrough.');
    await shot('hub-top');
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 600); await sleep(1800); }
    await shot('hub-scrolled');
    await page.mouse.wheel(0, -4000); await sleep(3500);
  },
  '08-render': async (page, shot) => {
    await openStudio(page); await openModal(page);
    await soft('find', () => findBusiness(page));
    await next(page);
    // A video is needed to render. Headless Chromium has no H.264 decoder, so PERSONALIZE_DEMO_SAMPLE can point at a VP9 .webm copy. Use the repo's own sample clip through the Upload tab (it stays in the browser).
    await glide(page, root(page).getByRole('tab', { name: /^upload/i }));
    await sleep(1500);
    await root(page).locator('input[type="file"]').first().setInputFiles(process.env.PERSONALIZE_DEMO_SAMPLE || path.resolve('scripts/guide-videos/media/sample-video.mp4'));
    await sleep(4000); await shot('uploaded');
    await next(page);
    await soft('preview', async () => { await glide(page, root(page).getByRole('button', { name: /preview my video/i })); await sleep(3000); });
    await next(page).catch(() => {});
    await say(page, 'Step 4: preview before and after. Free.');
    await sleep(4000); await shot('step4');
    await soft('approve', async () => { await glide(page, root(page).getByRole('button', { name: /approve this personalization/i })); await sleep(2500); });
    await say(page, 'Render branded video: in your browser, no sign-in, no AI credits.');
    // Approved by the owner for this clip only: it is the repo's own sample video, not third-party footage.
    await glide(page, root(page).getByRole('checkbox', { name: /right to use this video commercially/i }), { raw: true });
    await sleep(1500);
    await glide(page, root(page).getByRole('button', { name: /render branded video/i }));
    await sleep(4000); await shot('rendering');
    await root(page).getByRole('button', { name: /rendering/i }).waitFor({ state: 'hidden', timeout: 300000 }).catch(() => console.log('  render did not finish'));
    await sleep(2000); await shot('rendered');
    await soft('result', async () => { await page.evaluate(() => { const el = [...document.querySelectorAll('#remix-personalization-root *')].find((e) => e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible'); if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); }); await sleep(3500); await shot('result'); });
    console.log('  video elements:', await page.locator('#remix-personalization-root video').count(), 'links:', await page.locator('#remix-personalization-root a[download]').count());
  },
};

const browser = await launch();
const rec = createRecorder({ browser, dir: out, out });
for (const [name, fn] of Object.entries(scenes)) {
  if (only.length && !only.some((o) => name.includes(o))) continue;
  console.log(`recording ${name}`);
  const ok = await rec.runScene(name, false, fn, { init: STUB });
  console.log(ok ? '  ok' : `  FAILED: ${rec.results[`${name}Error`]}`);
}
await browser.close();
fs.mkdirSync(path.join(out, 'clips'), { recursive: true });
for (const s of rec.scenes) {
  const mp4 = path.join(out, 'clips', `${s.name}.mp4`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', s.video, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', mp4]);
  console.log(`  clip: ${mp4}`);
}
process.exit(rec.scenes.every((s) => s.ok) ? 0 : 1);
