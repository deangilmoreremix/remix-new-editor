#!/usr/bin/env node
// Records one full-use demo of a studio: a whole run (type a prompt, press Generate, watch it work, see the
// result), with a caption and a cursor, as a silent MP4.
//
//   node scripts/full-demos/record.mjs <slug>          # slug = a file in scripts/full-demos/demos/
//   npm run dev                                       # the app must be running (default http://localhost:3100)
//
// Nothing is billed and nothing leaves the machine. The generation request (the Supabase muapi-proxy call) is answered
// here with a result that already exists in the repo (a real previously generated image or clip from public/media), and a
// placeholder key plus a stand-in signed-in user keep the studio's own key and access checks happy. The studio code
// itself runs unchanged, so the demo shows its real controls, progress state and result screen.
//
// Needs ffmpeg on the PATH. Set PW_CHROMIUM_PATH to use an already installed Chromium.
/* global document, window, localStorage, btoa, MutationObserver */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const slug = process.argv[2];
if (!slug) { console.error('Usage: record.mjs <demo slug>'); process.exit(2); }
const BASE = (process.env.DEMO_BASE_URL || 'http://localhost:3100').replace(/\/$/, '');
const VIEW = { width: 1440, height: 900 };
const OUT = path.resolve(process.env.DEMO_OUT || path.join(here, '../../node_modules/.cache/full-demos'), slug);
const demo = JSON.parse(fs.readFileSync(path.join(here, 'demos', `${slug}.json`), 'utf8'));

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- on-screen guidance (same look as the studio tours): caption, studio tag, cursor, click ripple ----------
const OVERLAY_CSS = `
  #__demo{position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif}
  #__demo .cursor{position:absolute;left:0;top:0;width:28px;height:28px;opacity:0;filter:drop-shadow(0 2px 4px rgba(0,0,0,.6))}
  #__demo .ripple{position:absolute;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;border:3px solid #d9ff00;opacity:0}
  #__demo .ripple.go{animation:__rip .7s ease-out}
  @keyframes __rip{0%{opacity:.95;transform:scale(.4)}100%{opacity:0;transform:scale(3.2)}}
  #__demo .cap{position:absolute;left:50%;bottom:34px;max-width:1040px;padding:15px 28px;border-radius:16px;background:rgba(10,10,12,.9);color:#fff;font-size:25px;font-weight:500;line-height:1.38;text-align:center;border:1px solid rgba(255,255,255,.14);opacity:0;transform:translate(-50%,10px);transition:opacity .4s,transform .4s}
  #__demo .cap.on{opacity:1;transform:translate(-50%,0)}
  #__demo .tag{position:absolute;left:28px;top:22px;padding:8px 16px;border-radius:999px;background:#d9ff00;color:#0a0a0c;font-size:17px;font-weight:700;letter-spacing:.02em;opacity:0;transition:opacity .45s}
  #__demo .tag.on{opacity:1}`;

async function installOverlay(page) {
  await page.evaluate(({ css }) => {
    document.getElementById('__demo')?.remove();
    const root = document.createElement('div');
    root.id = '__demo';
    root.innerHTML = `<style>${css}</style><div class="ripple"></div>
      <svg class="cursor" viewBox="0 0 24 24"><path d="M4 2l15 9-6.5 1.5L9 19z" fill="#fff" stroke="#0a0a0c" stroke-width="1.5" stroke-linejoin="round"/></svg>
      <div class="tag"></div><div class="cap"></div>`;
    document.body.appendChild(root);
    const cursor = root.querySelector('.cursor');
    const ripple = root.querySelector('.ripple');
    // The cursor follows the real (invisible) mouse, so every glide and click is the page's own.
    document.addEventListener('mousemove', (e) => { cursor.style.opacity = 1; cursor.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; }, true);
    document.addEventListener('mousedown', (e) => { ripple.style.left = `${e.clientX}px`; ripple.style.top = `${e.clientY}px`; ripple.classList.remove('go'); void ripple.offsetWidth; ripple.classList.add('go'); }, true);
  }, { css: OVERLAY_CSS });
}

const caption = (page, text) => page.evaluate((t) => {
  const cap = document.querySelector('#__demo .cap');
  if (!cap) return;
  if (t) { cap.textContent = t; cap.classList.add('on'); } else cap.classList.remove('on');
}, text || '');

const tag = (page, text) => page.evaluate((t) => {
  const el = document.querySelector('#__demo .tag');
  if (el) { el.textContent = t || ''; el.classList.toggle('on', !!t); }
}, text || '');

let mouse = { x: VIEW.width * 0.55, y: VIEW.height * 0.55 };
async function glideTo(page, selector) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const steps = 38;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // ease in out
    await page.mouse.move(mouse.x + (to.x - mouse.x) * e, mouse.y + (to.y - mouse.y) * e);
    await sleep(16);
  }
  mouse = to;
  return el;
}

// ---- the generation call, answered locally -------------------------------------------------------------------
async function mockGeneration(context) {
  const polls = new Map();
  // `result` is a path the dev server already serves; `resultFile` is a local file (relative to this folder) served here.
  const resultUrl = demo.resultFile ? `${BASE}/__demo_media/${path.basename(demo.resultFile)}` : `${BASE}${demo.result}`;
  if (demo.resultFile) {
    const file = fs.readFileSync(path.join(here, demo.resultFile));
    const type = demo.resultFile.endsWith('.mp4') ? 'video/mp4' : demo.resultFile.endsWith('.mp3') ? 'audio/mpeg' : 'image/jpeg';
    await context.route('**/__demo_media/*', (route) => route.fulfill({ status: 200, contentType: type, headers: { ...CORS, 'accept-ranges': 'none' }, body: file }));
  }
  await context.route(/\/functions\/v1\//, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (!/muapi-proxy/.test(req.url())) return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: '{}' });
    let body = {};
    try { body = JSON.parse(req.postData() || '{}'); } catch { /* keep {} */ }
    const endpoint = String(body.endpoint || '');
    const json = (obj) => route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(obj) });
    const m = /^predictions\/([^/]+)\/result/.exec(endpoint);
    if (m) {
      const n = (polls.get(m[1]) || 0) + 1;
      polls.set(m[1], n);
      // First poll says "processing" so the studio's own progress state is on screen, then it completes.
      if (n < (demo.processingPolls ?? 2)) return json({ id: m[1], request_id: m[1], status: 'processing' });
      return json({ id: m[1], request_id: m[1], status: 'completed', outputs: [resultUrl], url: resultUrl });
    }
    if (endpoint === 'upload_file' || /upload/i.test(endpoint)) return json({ url: resultUrl, file_url: resultUrl });
    return json({ request_id: `demo-${Date.now()}`, id: `demo-${Date.now()}`, status: 'processing' });
  });
}

// ---- run ------------------------------------------------------------------------------------------------------
async function run() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: VIEW, recordVideo: { dir: OUT, size: VIEW } });
  await mockGeneration(context);
  const page = await context.newPage();
  // A placeholder key keeps the "set up your API keys" screen away (it is never valid), and a stand-in signed-in user
  // with legacy access satisfies the studio's access check. No real account or key is involved.
  await page.addInitScript(() => {
    try {
      const v = btoa('muapi_2024_demo-placeholder-key');
      for (const k of ['muapi_key', 'openai_key', 'pexels_key', 'pixabay_key', 'videodb_key']) if (!localStorage.getItem(k)) localStorage.setItem(k, v);
    } catch { /* storage unavailable */ }
    window.Clerk = { loaded: true, user: { id: 'user_demo', publicMetadata: { legacy_access: true } }, session: { getToken: async () => 'demo.token' }, addListener: () => () => {} };
    const kill = () => { for (const h of document.querySelectorAll('h2')) if (/set up your API keys/i.test(h.textContent || '')) (h.closest('.fixed') || h.parentElement?.parentElement)?.remove(); };
    new MutationObserver(kill).observe(document, { childList: true, subtree: true });
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));

  await page.goto(`${BASE}/?dev=#/${demo.route}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(demo.ready || 'textarea', { timeout: 90000 });
  await page.keyboard.press('Escape').catch(() => {});
  await sleep(2500);
  await installOverlay(page);
  await tag(page, demo.name);
  await sleep(600);

  for (const [i, step] of demo.steps.entries()) {
    if ('caption' in step) await caption(page, step.caption);
    if (step.move) await glideTo(page, step.move);
    if (step.click) { await glideTo(page, step.click); await sleep(250); await page.locator(step.click).first().click(); }
    if (step.type) {
      await glideTo(page, step.type.selector);
      await page.locator(step.type.selector).first().click();
      await page.locator(step.type.selector).first().pressSequentially(step.type.text, { delay: step.type.delay ?? 55 });
    }
    if (step.waitFor) await page.waitForSelector(step.waitFor, { timeout: step.timeout ?? 60000, state: 'visible' });
    await sleep(step.wait ?? 600);
    process.stdout.write(`  step ${i + 1}/${demo.steps.length}\r`);
  }
  await caption(page, '');
  await sleep(800);
  const video = page.video();
  await context.close();
  await browser.close();
  const webm = await video.path();
  const mp4 = path.join(OUT, 'demo.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', webm, '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
  const secs = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4]).toString().trim();
  console.log(`\n${slug}: ${Number(secs).toFixed(1)}s, ${(fs.statSync(mp4).size / 1024).toFixed(0)} KB -> ${mp4}${errors.length ? `\n  page errors: ${errors.slice(0, 3).join(' | ')}` : ''}`);
}

run().catch((e) => { console.error(e); process.exit(1); });
