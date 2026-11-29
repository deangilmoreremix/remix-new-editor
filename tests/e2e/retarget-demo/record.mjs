/* global process, console, document, setTimeout */
// Records: (1) attach Retarget  (2) a viewer watches  (3) Analytics + Retarget stats.
// Usage: node tests/e2e/retarget-demo/record.mjs [workdir]   (see README.md; run signin.mjs first)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const dir = process.argv[2] || process.env.RETARGET_DEMO_DIR || path.join(os.tmpdir(), 'retarget-demo');
fs.mkdirSync(dir, { recursive: true });

// Free, local test clip (20s, 3 sections at 0:00 / 0:08 / 0:14). Nothing paid is generated.
const clip = `${dir}/demo-clip.mp4`;
if (!fs.existsSync(clip)) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=20',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip]);
}
const out = `${dir}/out`;
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });

const VIEW = { width: 1920, height: 1080 };
const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Visible cursor + click ripple, injected on every navigation.
const OVERLAY = `(() => {
  const css = '.__cur{position:fixed;width:26px;height:26px;border-radius:50%;background:rgba(255,90,90,.45);border:2px solid rgba(255,40,40,.9);pointer-events:none;z-index:2147483647;transform:translate(-50%,-50%);left:-50px;top:-50px;transition:transform .08s}'
   + '.__cur.dn{transform:translate(-50%,-50%) scale(.75);background:rgba(255,40,40,.8)}'
   + '.__rip{position:fixed;width:44px;height:44px;border-radius:50%;background:rgba(234,88,12,.45);pointer-events:none;z-index:2147483646;transform:translate(-50%,-50%) scale(0);animation:__r .45s ease-out forwards}'
   + '@keyframes __r{to{transform:translate(-50%,-50%) scale(2.2);opacity:0}}'
   + '#__cap{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:1400px;padding:14px 28px;border-radius:14px;background:rgba(10,12,18,.88);border:1px solid rgba(200,255,0,.55);color:#fff;font:600 28px/1.3 Inter,system-ui,sans-serif;z-index:2147483647;pointer-events:none;text-align:center}';
  const init = () => {
    if (document.getElementById('__curstyle')) return;
    const st = document.createElement('style'); st.id = '__curstyle'; st.textContent = css; document.head.appendChild(st);
    const c = document.createElement('div'); c.className = '__cur'; c.id = '__cur'; document.body.appendChild(c);
  };
  window.addEventListener('mousemove', (e) => { init(); const c = document.getElementById('__cur'); if (c) { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; } }, true);
  window.addEventListener('mousedown', (e) => { init(); const c = document.getElementById('__cur'); c && c.classList.add('dn');
    const r = document.createElement('div'); r.className = '__rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 500); }, true);
  window.addEventListener('mouseup', () => { const c = document.getElementById('__cur'); c && c.classList.remove('dn'); }, true);
  document.addEventListener('DOMContentLoaded', init);
})();`;

const caption = (page, text) => page.evaluate((t) => {
  let el = document.getElementById('__cap');
  if (!el) { el = document.createElement('div'); el.id = '__cap'; document.body.appendChild(el); }
  el.textContent = t;
}, text).catch(() => {});

async function newScene(name, { signedIn }) {
  const ctx = await browser.newContext({
    viewport: VIEW,
    ...(signedIn ? { storageState: `${dir}/state.json` } : {}),
    recordVideo: { dir: `${out}/${name}`, size: VIEW },
  });
  await ctx.addInitScript(OVERLAY);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  return { ctx, page };
}

// Glide the visible cursor to an element, then click it.
async function glide(page, locator, { pause = 450 } = {}) {
  const el = locator.first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const box = await el.boundingBox();
  if (!box) throw new Error('no bounding box for ' + locator);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 });
  await sleep(pause);
  await el.click();
}
// Scroll the Project Manager panel (it is shorter than the page) with the wheel.
async function wheel(page, total, x = 990, y = 800) {
  await page.mouse.move(x, y, { steps: 10 });
  for (let d = 0; d < total; d += 80) { await page.mouse.wheel(0, 80); await sleep(60); }
}
async function openPanel(page) {
  await page.goto('https://smartvid.app/timeline', { waitUntil: 'domcontentloaded' });
  await sleep(4500);
  const skip = page.getByRole('button', { name: /skip for now/i });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

let watchUrl = null;
const results = {};

// ---------------- Scene 1: attach Retarget ----------------
{
  const { ctx, page } = await newScene('1-attach', { signedIn: true });
  try {
    await openPanel(page);
    await caption(page, 'Step 1 · Publish a video with Retarget turned on');
    await sleep(1800);
    await glide(page, page.getByText('Published & analytics', { exact: true }));
    await sleep(1500);
    await glide(page, page.getByText('Add a video from elsewhere', { exact: true }));
    await sleep(1200);
    await glide(page, page.getByLabel('Title', { exact: true }));
    await page.getByLabel('Title', { exact: true }).pressSequentially('Retarget Demo', { delay: 70 });
    await sleep(500);
    await page.getByLabel('Video file').setInputFiles(clip);
    await sleep(900);
    await glide(page, page.getByLabel('Sections'));
    await page.getByLabel('Sections').pressSequentially('0:00 Intro\n0:08 Pricing\n0:14 Book a call', { delay: 35 });
    await sleep(1200);
    await caption(page, 'Sections tie parts of the video to interests Retarget can follow');
    await sleep(1800);
    await glide(page, page.getByRole('button', { name: 'Publish with Retarget' }));
    await page.getByText(/Published with Retarget on/).first().waitFor({ timeout: 90000 });
    await caption(page, 'Published with Retarget on. The video now has a public link');
    await sleep(2500);
    watchUrl = await page.locator('a[href*="/watch/"]').first().getAttribute('href');
    results.watchUrl = watchUrl;
    await page.screenshot({ path: `${out}/s1-published.png` });
    // Show the Retarget tab for this video.
    await caption(page, 'Open the video’s Retarget tab');
    await glide(page, page.getByRole('button', { name: 'Analytics', exact: true }).last());
    await sleep(2500);
    await glide(page, page.getByText('Retarget', { exact: true }));
    await sleep(2500);
    await page.screenshot({ path: `${out}/s1-retarget.png` });
    await caption(page, 'Map each section to an interest: Pricing, Book a call');
    await wheel(page, 900);
    await sleep(1500);
    const MAP = [['0', 'topic', 'Intro'], ['1', 'pricing', 'Pricing plans'], ['2', 'cta', 'Book a call']];
    for (const [i, type, label] of MAP) {
      const inp = page.locator(`input[data-label="${i}"]`);
      await glide(page, inp, { pause: 250 });
      await inp.pressSequentially(label, { delay: 55 });
      await page.locator(`select[data-type="${i}"]`).selectOption(type);
      await sleep(500);
    }
    await sleep(800);
    await glide(page, page.locator('[data-save-map]'));
    await sleep(2500);
    await page.screenshot({ path: `${out}/s1-mapped.png` });
  } catch (e) { results.scene1Error = String(e).slice(0, 300); await page.screenshot({ path: `${out}/s1-error.png` }).catch(() => {}); }
  results.v1 = await page.video().path();
  await ctx.close();
}
if (!watchUrl) { console.log(JSON.stringify(results, null, 1)); await browser.close(); process.exit(2); }
if (watchUrl.startsWith('/')) watchUrl = 'https://smartvid.app' + watchUrl;

// ---------------- Scene 2: a viewer watches ----------------
{
  const { ctx, page } = await newScene('2-view', { signedIn: false });
  const events = [];
  page.on('response', (r) => { if (/video-events/.test(r.url())) events.push(r.status()); });
  try {
    await page.goto(watchUrl, { waitUntil: 'domcontentloaded' });
    await sleep(2500);
    await caption(page, 'Step 2 · A viewer opens the public link (no account needed)');
    await sleep(2500);
    await glide(page, page.getByRole('button', { name: 'Play video' }));
    await caption(page, 'Every play, watch and click is recorded for the owner');
    await sleep(22500);
    await page.screenshot({ path: `${out}/s2-watched.png` });
    // Stay on the page: the tracker ships the final watch time + completion on its normal 15s flush.
    try { await glide(page, page.getByText('What this page records', { exact: false }), { pause: 300 }); } catch { /* the disclosure is optional */ }
    await caption(page, 'The page is transparent about what it records');
    await sleep(17500);
    await page.screenshot({ path: `${out}/s2-records.png` });
  } catch (e) { results.scene2Error = String(e).slice(0, 300); }
  results.eventResponses = events;
  results.v2 = await page.video().path();
  await ctx.close();
}
await sleep(12000); // let the ingest function settle

// ---------------- Scene 3: Analytics + Retarget stats ----------------
{
  const { ctx, page } = await newScene('3-stats', { signedIn: true });
  try {
    await openPanel(page);
    await caption(page, 'Step 3 · Back in the dashboard, the view shows up');
    await glide(page, page.getByText('Published & analytics', { exact: true }));
    await sleep(3500);
    await page.screenshot({ path: `${out}/s3-panel.png` });
    await glide(page, page.getByRole('button', { name: 'Analytics', exact: true }).last());
    await sleep(3500);
    await caption(page, 'Overview: plays, unique viewers, completion, watch time');
    await wheel(page, 480);
    await sleep(2500);
    await page.screenshot({ path: `${out}/s3-overview.png` });
    await wheel(page, 480);
    await sleep(2000);
    await wheel(page, -960);
    await sleep(800);
    await caption(page, 'Engagement: where viewers stay');
    await glide(page, page.getByRole('button', { name: 'Engagement', exact: true }));
    await sleep(2500);
    await wheel(page, 480);
    await sleep(2500);
    await page.screenshot({ path: `${out}/s3-engagement.png` });
    await wheel(page, -480);
    await caption(page, 'Retarget: what this viewer was interested in');
    await glide(page, page.getByText('Retarget', { exact: true }));
    await sleep(3000);
    await page.screenshot({ path: `${out}/s3-retarget.png` });
    await wheel(page, 480);
    await sleep(2500);
    await caption(page, 'Notifications: alerts when viewers show interest');
    await glide(page, page.getByText('Notifications', { exact: true }));
    await sleep(3000);
    await page.screenshot({ path: `${out}/s3-notifications.png` });
  } catch (e) { results.scene3Error = String(e).slice(0, 300); await page.screenshot({ path: `${out}/s3-error.png` }).catch(() => {}); }
  results.v3 = await page.video().path();
  await ctx.close();
}

await browser.close();
fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));

// Stitch the three segments into one MP4. Leading seconds are page-load (dark) frames, so they are skipped.
if (results.v1 && results.v2 && results.v3 && !results.scene1Error && !results.scene2Error && !results.scene3Error) {
  const mp4 = `${out}/retarget-demo.mp4`;
  const f = (i) => `[${i}:v]fps=30,scale=1920:1080,setsar=1[v${i}]`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error',
    '-ss', '5.2', '-i', results.v1, '-ss', '3.0', '-i', results.v2, '-ss', '5.7', '-i', results.v3,
    '-filter_complex', `${f(0)};${f(1)};${f(2)};[v0][v1][v2]concat=n=3:v=1:a=0[v]`,
    '-map', '[v]', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
  results.mp4 = mp4;
}
console.log(JSON.stringify(results, null, 1));
