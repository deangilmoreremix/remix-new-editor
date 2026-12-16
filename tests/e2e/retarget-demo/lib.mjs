/* global document, setTimeout */
// Helpers shared by the recorders (record.mjs, record-before.mjs): a visible cursor and captions, safe clicking, scene recording.
import { chromium } from './config.mjs';

export const VIEW = { width: 1920, height: 1080 };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const launch = () => chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

export const OVERLAY = `(() => {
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


export const caption = (page, text) => page.evaluate((t) => {
  let el = document.getElementById('__cap');
  if (!el) { el = document.createElement('div'); el.id = '__cap'; document.body.appendChild(el); }
  el.textContent = t;
}, text).catch(() => {});

// Controls that can spend credits, generate something, or send something. The recorders never click these.
const REFUSE = /create follow-up|make a video for me|pick a template video|^generate\b|fill gap|write the page with ai|send|submit/i;

/** Glide the visible cursor to an element, then click it. Refuses any control in REFUSE. */
export async function glide(page, locator, { pause = 450, raw = false } = {}) {
  const el = locator.filter({ visible: true }).first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const label = ((await el.innerText().catch(() => '')) || '').trim();
  if (REFUSE.test(label)) throw new Error(`Refusing to click "${label.slice(0, 40)}": it can spend credits or send something`);
  const box = await el.boundingBox();
  if (!box) throw new Error('no bounding box for ' + locator);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 });
  await sleep(pause);
  // `raw` clicks the spot under the cursor, for controls whose hover tooltip makes Playwright's own click wait forever.
  if (raw) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); else await el.click();
}

/** Glide the cursor to an element without clicking (to point at something). */
export async function point(page, locator, { pause = 600 } = {}) {
  const el = locator.filter({ visible: true }).first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const box = await el.boundingBox();
  if (!box) return;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 });
  await sleep(pause);
}

/** Scroll the Project Manager panel (it is shorter than the page) with the wheel. */
export async function wheel(page, total, x = 990, y = 800) {
  await page.mouse.move(x, y, { steps: 10 });
  const step = total < 0 ? -80 : 80;
  for (let d = 0; d < Math.abs(total); d += 80) { await page.mouse.wheel(0, step); await sleep(60); }
}

export async function openPanel(page) {
  await page.goto('https://smartvid.app/timeline', { waitUntil: 'domcontentloaded' });
  await sleep(4500);
  const skip = page.getByRole('button', { name: /skip for now/i });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

/**
 * Scene recording for one run. `dir` holds state.json (the QA login), `out` receives <out>/raw/<scene>/*.webm and screenshots.
 * runScene(name, signedIn, fn, { init }) records `fn(page, shot)` in its own browser context; `init` runs in the page before it loads.
 */
export function createRecorder({ browser, dir, out }) {
  const results = {};
  const scenes = [];
  async function newScene(name, { signedIn, init, initArg }) {
    const ctx = await browser.newContext({
      viewport: VIEW,
      ...(signedIn ? { storageState: `${dir}/state.json` } : {}),
      recordVideo: { dir: `${out}/raw/${name}`, size: VIEW },
    });
    await ctx.addInitScript(OVERLAY);
    if (init) await ctx.addInitScript(init, initArg);
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    return { ctx, page };
  }
  async function runScene(name, signedIn, fn, opts = {}) {
    const { ctx, page } = await newScene(name, { signedIn, ...opts });
    const shot = (label) => page.screenshot({ path: `${out}/${name}-${label}.png` });
    let ok = true;
    try { await fn(page, shot); } catch (e) {
      ok = false; results[`${name}Error`] = String(e).slice(0, 300);
      await shot('error').catch(() => {});
    }
    const video = await page.video().path();
    await ctx.close();
    scenes.push({ name, video, ok });
    return ok;
  }
  return { results, scenes, runScene };
}
