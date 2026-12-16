/* global document, window, setTimeout, process */
// Helpers for the help-video recorder: visible cursor, captions, safe clicking, the step() helper.
import fs from 'node:fs';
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
  if (!t) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = '__cap'; document.body.appendChild(el); }
  el.textContent = t;
}, text).catch(() => {});

// Controls that can spend credits, generate, send e-mail/push or post to a third party. Never clicked by any script here.
export const REFUSE = /create follow-up|make a video for me|pick a template video|^generate\b|fill gap|write the page with ai|\bsend\b|submit|publish to social|post now|schedule post|send campaign|add to mailerlite|^connect\b|enable on this device|enable push|subscribe|make my video|^post\b/i;

export const refused = (label) => REFUSE.test(String(label || '').trim());

async function labelOf(el) {
  const t = ((await el.innerText().catch(() => '')) || '').trim();
  const a = (await el.getAttribute('aria-label').catch(() => '')) || '';
  return `${t} ${a}`.trim();
}

/** Glide the visible cursor to an element, then click it. Refuses any control in REFUSE. */
export async function glide(page, locator, { pause = 450, raw = false } = {}) {
  const el = locator.filter({ visible: true }).first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const label = await labelOf(el);
  if (refused(label)) throw new Error(`Refusing to click "${label.slice(0, 40)}": it can spend credits or send something`);
  const box = await el.boundingBox({ timeout: 4000 });
  if (!box) throw new Error('no bounding box for ' + locator);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 });
  await sleep(pause);
  if (raw) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); else await el.click({ timeout: 15000 });
}

/** Glide the cursor to an element without clicking. */
export async function point(page, locator, { pause = 600 } = {}) {
  const el = locator.filter({ visible: true }).first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const box = await el.boundingBox({ timeout: 4000 });
  if (!box) throw new Error('nothing to point at: ' + locator);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 });
  await sleep(pause);
}

/** Type into a field with the cursor on it. */
export async function typeInto(page, locator, text, { delay = 45, clear = true } = {}) {
  await glide(page, locator, { pause: 250 });
  const el = locator.filter({ visible: true }).first();
  if (/^\d{1,2}:\d{2}$/.test(text)) { await el.fill(text); return; } // time inputs
  if (clear) await el.press('Control+a').catch(() => {});
  await el.pressSequentially(text, { delay });
}

export async function wheel(page, total, x = 990, y = 700) {
  await page.mouse.move(x, y, { steps: 10 });
  const step = total < 0 ? -80 : 80;
  for (let d = 0; d < Math.abs(total); d += 80) { await page.mouse.wheel(0, step); await sleep(60); }
}

export const skipWelcome = async (page) => {
  const skip = page.getByRole('button', { name: /skip for now/i });
  if (await skip.isVisible().catch(() => false)) await skip.click();
};

export const tab = (page, name) => page.locator('button.top-nav__tab').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });

export const readJson = (f, fallback = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };

/**
 * Observed on production (2026-12-16): the owner's lead list (`lead-capture` action "list") is sent with the anonymous key
 * instead of the signed-in token (src/lib/supabase.js applyIdentity only sets the token on `rest` and `storage`, not on
 * `functions`), so the function answers with an empty list and the Leads table reads 0 even though the leads exist.
 * For the recording only, give that one request the same verified token the page's own REST calls already carry,
 * so the table shows what the owner's leads really are. The token is never printed or stored.
 */
export async function installLeadListAuth(ctx) {
  let bearer = null;
  ctx.on('request', (r) => {
    if (!/\/rest\/v1\//.test(r.url())) return;
    const a = r.headers().authorization;
    if (a && a.length > 250) bearer = a;
  });
  await ctx.route(/\/functions\/v1\/lead-capture/, (route) => {
    const headers = route.request().headers();
    if (bearer && (headers.authorization || '').length < 250) headers.authorization = bearer;
    return route.continue({ headers });
  });
}

/**
 * Direct access to the account's own database API with the page's own verified token (read from the page's REST requests,
 * never printed, never written to disk). Used only by setup/cleanup to read what the account holds and to remove what the
 * help-video run created. Row-level security limits every call to the signed-in QA user's rows.
 */
export function captureRest(page) {
  const c = { base: '', apikey: '', auth: '' };
  page.on('request', (r) => {
    const u = r.url();
    if (!/\/rest\/v1\//.test(u)) return;
    const h = r.headers();
    if (h.authorization && h.authorization.length > 250 && h.apikey) { c.base = new URL(u).origin; c.apikey = h.apikey; c.auth = h.authorization; }
  });
  return c;
}
export async function waitRest(c, ms = 30000) {
  for (let t = 0; t < ms && !c.auth; t += 250) await sleep(250);
  if (!c.auth) throw new Error('the page made no authenticated database call (is the QA session valid?)');
}
export async function rest(c, method, pathAndQuery, body, prefer = 'return=representation') {
  await waitRest(c);
  const res = await fetch(`${c.base}/rest/v1/${pathAndQuery}`, {
    method,
    headers: { apikey: c.apikey, Authorization: c.auth, 'Content-Type': 'application/json', Prefer: prefer },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${pathAndQuery.split('?')[0]} -> ${res.status} ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : null;
}
export async function rpc(c, name, args) {
  await waitRest(c);
  const res = await fetch(`${c.base}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: c.apikey, Authorization: c.auth, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const text = await res.text();
  if (!res.ok) throw new Error(`rpc ${name} -> ${res.status} ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : null;
}
