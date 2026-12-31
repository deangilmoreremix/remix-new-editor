// Shared helpers for the showcase recorder: opens the real modal, drives it with a visible cursor and records sharp 1080p video.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { mockApis, SITE } from './fixture.mjs';

const require = createRequire(path.join(process.env.REPO_ROOT || process.cwd(), 'package.json'));
const { chromium } = require('playwright');
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const APP = {
  go: { name: 'SmartVideo GO', url: 'http://localhost:3111', accent: '#22d3ee', ink: '#041317' },
  smartvid: { name: 'SmartVid', url: 'http://localhost:3100', accent: '#d9ff00', ink: '#101400' },
}[process.env.SHOWCASE_APP || 'smartvid'];

export const launch = () => chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--font-render-hinting=none'] });

const overlay = ({ accent, ink }) => {
  const css = `#__cur{position:fixed;left:-60px;top:-60px;width:30px;height:30px;z-index:2147483647;pointer-events:none;transition:transform .12s}#__cur.dn{transform:scale(.8)}
  .__rip{position:fixed;width:46px;height:46px;border-radius:50%;border:3px solid ${accent};pointer-events:none;z-index:2147483646;transform:translate(-50%,-50%) scale(.2);animation:__r .5s ease-out forwards}@keyframes __r{to{transform:translate(-50%,-50%) scale(1.7);opacity:0}}
  #__cap{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);max-width:1000px;padding:11px 22px;border-radius:14px;background:${accent};color:${ink};font:700 21px/1.3 Inter,system-ui,sans-serif;z-index:2147483645;pointer-events:none;text-align:center;box-shadow:0 14px 50px rgba(0,0,0,.6)}#__cap:empty{display:none}
  .driver-overlay,.driver-popover,nextjs-portal{display:none!important}`;
  const init = () => {
    if (document.getElementById('__cur') || !document.body) return;
    const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    const c = document.createElement('div'); c.id = '__cur';
    c.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2l15 11.5-6.8 1L8.6 21z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    const cap = document.createElement('div'); cap.id = '__cap'; document.body.appendChild(cap);
  };
  document.addEventListener('DOMContentLoaded', init);
  addEventListener('mousemove', (e) => { init(); const c = document.getElementById('__cur'); if (c) { c.style.left = `${e.clientX - 5}px`; c.style.top = `${e.clientY - 3}px`; } }, true);
  addEventListener('mousedown', (e) => { document.getElementById('__cur')?.classList.add('dn'); const r = document.createElement('div'); r.className = '__rip'; r.style.left = `${e.clientX}px`; r.style.top = `${e.clientY}px`; document.body.appendChild(r); setTimeout(() => r.remove(), 600); }, true);
  addEventListener('mouseup', () => document.getElementById('__cur')?.classList.remove('dn'), true);
};

export async function openModal(browser, { scale = 1, slowMs } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: scale, acceptDownloads: true });
  await mockApis(context, { slowMs });
  await context.addInitScript(overlay, APP);
  await context.addInitScript(() => {
    const seen = JSON.stringify({ __disabled__: { version: 1, seenAt: '2026-01-01' } });
    for (const u of ['guest', 'dev']) localStorage.setItem(`smartvideo-tours-v1:${u}`, seen);
  });
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  if (APP.url.endsWith('3111')) {
    // The repo's dev-only offline mode: the bypass cookie, with documents fetched outside the browser so the placeholder Clerk key never redirects.
    await context.addCookies([{ name: '__e2e_auth_bypass', value: '1', url: APP.url }]);
    await context.route(`${APP.url}/**`, async (r) => {
      if (r.request().resourceType() !== 'document') return r.fallback();
      const f = await fetch(r.request().url(), { headers: { cookie: '__e2e_auth_bypass=1' } });
      return r.fulfill({ status: f.status, headers: { 'content-type': 'text/html' }, body: await f.text() });
    });
    await page.goto(`${APP.url}/personalization-demo?test=true`, { waitUntil: 'domcontentloaded', timeout: 240000 });
  } else {
    await page.goto(`${APP.url}/?dev#/image`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.btn-personalize', { timeout: 240000 });
    await sleep(2500);
    // The first open on a dev server can reload the page while it bundles the modal, so press the button again if nothing opened.
    for (let i = 0; i < 5 && !(await page.locator('#personalize-title').count()); i++) {
      await page.locator('.btn-personalize').first().click({ timeout: 30000 }).catch(() => {});
      await page.locator('#personalize-title').waitFor({ timeout: 45000 }).catch(() => {});
    }
  }
  await page.locator('#personalize-title').waitFor({ timeout: 240000 });
  await sleep(2500);
  return { context, page, ...driver(page) };
}

/** The mouse, typing and caption moves every scene is written with. */
export function driver(page) {
  const root = page.getByRole('dialog').filter({ has: page.locator('#personalize-title') }).first();
  const pace = process.env.FAST ? 0.15 : 1;
  const rest = (ms) => sleep(ms * pace);
  const btn = (name) => root.getByRole('button', { name }).filter({ visible: true }).first();
  const id = (t) => root.locator(`[data-testid="${t}"]`).filter({ visible: true }).first();
  const say = (text) => page.evaluate((t) => { const c = document.getElementById('__cap'); if (c) c.textContent = t; }, text);
  const show = async (loc) => {
    await loc.waitFor({ state: 'visible', timeout: 20000 });
    await loc.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    await rest(750);
    // A busy page scrolls slowly: only measure once the target has stopped moving.
    for (let i = 0, y = null; i < 20; i++) { const n = (await loc.boundingBox())?.y; if (y !== null && n === y) break; y = n; await sleep(120); }
  };
  const glide = async (loc) => {
    await show(loc);
    const b = await loc.boundingBox();
    await page.mouse.move(b.x + Math.min(b.width / 2, 420), b.y + b.height / 2, { steps: process.env.FAST ? 3 : 26 });
    await rest(320);
  };
  const click = async (loc, after = 900) => { await glide(loc); await loc.click({ timeout: 15000 }); await rest(after); };
  const type = async (loc, text) => { await click(loc, 120); await loc.fill(''); await loc.pressSequentially(text, { delay: 34 * pace }); await rest(350); };
  const step = async (n) => { await click(root.getByRole('button', { name: new RegExp(`step ${n}`, 'i') }).first(), 1400); };
  return { root, btn, id, say, show, glide, click, type, step, rest };
}

/** Quickly brings the modal to a starting point, before a scene's recording begins. */
export async function prepare(s, upTo) {
  const { root } = s;
  const tap = async (l, ms = 700) => { await l.scrollIntoViewIfNeeded(); await l.click({ timeout: 30000 }); await sleep(ms); };
  if (upTo === 'start') return;
  await tap(root.getByRole('button', { name: /search by name and location/i }));
  await root.locator('#guided-business-niche').selectOption('restaurants-food');
  await root.locator('#guided-business-location').fill('Tampa, FL');
  await tap(root.getByRole('button', { name: /^search$/i }));
  await root.getByRole('button', { name: /use this/i }).first().waitFor({ timeout: 30000 });
  if (upTo === 'results') return;
  await tap(root.getByRole('button', { name: /use this/i }).first(), 1200);
  const site = root.getByPlaceholder(/https:\/\/(yourbusiness|joes)/i);
  if ((await site.count()) && !(await site.inputValue())) await site.fill(SITE);
  await tap(root.getByTestId('discovery-depth').getByText('Deep', { exact: true }));
  await tap(root.getByRole('button', { name: /find business assets/i }));
  await root.getByTestId('found-content-tabs').waitFor({ timeout: 60000 });
  await sleep(2200);
  if (upTo === 'found') return;
  await root.getByRole('button', { name: /^use \d+ assets/i }).first().evaluate((el) => el.click()); await sleep(1300);
  await tap(root.getByRole('button', { name: /step 2/i }), 700);
  if (upTo === 'video') return;
  await tap(root.getByRole('tab', { name: /ai demos/i }).or(root.getByRole('button', { name: /ai demos/i })).first(), 1500);
  await root.getByPlaceholder(/search demos/i).fill('gourmet burger');
  await sleep(800);
  await tap(root.locator('[data-testid*="gourmet-burger-ugc-taste-test"]').first(), 2500);
  if (upTo === 'chosen') return;
  await tap(root.getByRole('button', { name: /step 3/i }), 2000);
  if (upTo === 'personalize') return;
  await root.getByPlaceholder(/a short opening line/i).or(root.getByLabel(/^headline/i)).first().fill('Fire-grilled. Hand-built.'); await sleep(500);
  await tap(root.getByRole('button', { name: /step 4/i }), 4000);
  if (upTo === 'preview') return;
  // The complete editor, with every panel, is the last tab of Advanced Editing.
  await tap(root.getByRole('button', { name: /advanced editing/i }).first(), 1500);
  await tap(root.getByTestId('pz-tab-create'), 1200);
  const overlays = root.getByTestId('pz-pill-create-overlays'); if (await overlays.count()) await tap(overlays, 1500);
}

/** Records the page through the browser's own frame stream (much sharper than recordVideo) and writes a 30 fps mp4. */
export async function startRecording(page, file) {
  const dir = `${file}.frames`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page); const frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const name = `${String(frames.length).padStart(6, '0')}.jpg`; fs.writeFileSync(path.join(dir, name), Buffer.from(data, 'base64'));
    frames.push({ name, t: metadata.timestamp }); cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  const began = Date.now() / 1000;
  return async () => {
    await cdp.send('Page.stopScreencast').catch(() => {}); const end = Date.now() / 1000;
    if (!frames.length) throw new Error('no frames were recorded');
    frames[0].t = Math.min(frames[0].t, began);
    const list = frames.map((f, i) => `file '${f.name}'\nduration ${Math.max(0.001, (frames[i + 1]?.t ?? end) - f.t).toFixed(4)}`).join('\n');
    fs.writeFileSync(path.join(dir, 'list.txt'), `${list}\nfile '${frames.at(-1).name}'\n`);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'list.txt', '-vf', 'fps=30,scale=1920:1080:flags=lanczos', '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.resolve(file)], { cwd: dir, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
    fs.rmSync(dir, { recursive: true, force: true });
    return end - frames[0].t;
  };
}
