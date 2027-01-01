// Shared helpers for the UI parity capture (dev-only auth fixture: signs a session JWT for the LOCAL throwaway user with the LOCAL throwaway JWT_SECRET; the secret is read from the scratch .env and never printed).
const fs = require('fs');
const path = require('path');
const ROOT = process.env.PARITY_ROOT || '/tmp/claude-0/s/590833020237/scratchpad/v2parity';
const TREE = process.env.TREE || 'final-A';
const CFG = { upstream: { base: 'http://localhost:4100', api: 'http://localhost:3100' }, patched: { base: 'http://localhost:4200', api: 'http://localhost:3200' }, 'final-A': { base: process.env.PM_FRONT || 'http://localhost:4200', api: 'http://localhost:3200' } }[TREE]; // patched2 = patches 0001..0015 + brand (slice: v2-patch-0013)
const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright');
function authToken() {
  const env = fs.readFileSync(path.join(ROOT, TREE + '/.env'), 'utf8');
  const m = env.match(/^JWT_SECRET=(.*)$/m);
  const secret = m[1].replace(/^["']|["']$/g, '');
  const jwt = require(path.join(ROOT, TREE + '/node_modules/jsonwebtoken'));
  return jwt.sign({ id: '3135cc02-6cd6-43d0-a1d8-f2e20a8537bc' }, secret, { expiresIn: '25d' });
}
const BASE = CFG.base;
const FIXED_TIME = '2026-12-17T12:00:00Z'; // Thursday
const NO_ANIM_CSS = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}`;
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
async function launch() {
  return chromium.launch({ headless: true, args: ['--no-sandbox', '--no-proxy-server'] });
}
async function newCtx(browser, { vp = 'desktop', auth = true, mode = 'dark', cookies = [], tour = false, locale = 'en-US' } = {}) {
  const ctx = await browser.newContext({
    viewport: VIEWPORTS[vp], deviceScaleFactor: 1, locale, timezoneId: 'UTC',
    isMobile: vp === 'mobile', hasTouch: vp === 'mobile', reducedMotion: 'reduce',
  });
  const jar = [{ name: 'mode', value: mode, url: BASE }, ...cookies.map((c) => ({ ...c, url: BASE }))];
  if (auth) { jar.push({ name: 'auth', value: authToken(), url: BASE }); jar.push({ name: 'csrf_token', value: 'p13-local-double-submit-token-0123456789abcdef0123456789abcdef', url: BASE }); } // double-submit CSRF cookie the frontend echoes in x-csrf-token (a real login sets it; the forged session needs it for PUT/POST)
  await ctx.addCookies(jar);
  if (!tour) await ctx.addInitScript(() => { try { localStorage.setItem('guided_tours_v1:3135cc02-6cd6-43d0-a1d8-f2e20a8537bc', JSON.stringify({ disabled: true, seen: [] })); } catch {} });
  return ctx;
}
async function newPage(ctx) {
  const page = await ctx.newPage();
  const blocked = [];
  await ctx.route(/^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/]).*/, (r) => { try { blocked.push(new URL(r.request().url()).host); } catch {} return r.abort('blockedbyclient'); });
  await page.clock.setFixedTime(new Date(FIXED_TIME));
  const errs = { console: [], failed: [], http: [], api: [] };
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.console.push(m.type()[0] + ': ' + m.text().slice(0, 200)); });
  page.on('requestfailed', (r) => errs.failed.push(`${r.method()} ${r.url().replace(BASE, '')} ${r.failure()?.errorText}`.slice(0, 200)));
  page.on('response', (r) => { if (r.status() >= 400) errs.http.push(`${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`.slice(0, 200)); });
  page.on('request', (r) => { const u = r.url(); if (u.startsWith(CFG.api)) errs.api.push(`${r.method()} ${new URL(u).pathname}`); });
  errs.blocked = blocked; page._errs = errs;
  return page;
}
async function settle(page, ms = 900) {
  try { await page.waitForLoadState('networkidle', { timeout: 20000 }); } catch {}
  await page.addStyleTag({ content: NO_ANIM_CSS }).catch(() => {});
  await page.waitForTimeout(ms);
  try { await page.waitForLoadState('networkidle', { timeout: 8000 }); } catch {}
}
// Extract visible text + interactive controls with bounding boxes.
async function extract(page) {
  return page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.display === 'none' || parseFloat(s.opacity) === 0) return false;
      return true;
    };
    const sel = 'button, a[href], input, select, textarea, [role=button], [role=tab], [role=link], [role=menuitem], [role=checkbox], [role=switch], [role=radio], [role=combobox], [role=option]';
    const controls = [];
    document.querySelectorAll(sel).forEach((el) => {
      if (!vis(el)) return;
      const r = el.getBoundingClientRect();
      const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('alt') || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 120);
      controls.push({
        tag: el.tagName.toLowerCase(), role: el.getAttribute('role') || '', type: el.getAttribute('type') || '',
        name, href: el.tagName === 'A' ? (el.getAttribute('href') || '').slice(0, 120) : '',
        x: Math.round((r.x + scrollX) * 10) / 10, y: Math.round((r.y + scrollY) * 10) / 10,
        w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10,
      });
    });
    // visible text lines
    const text = (document.body.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
    return { title: document.title, text, controls, docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth };
  });
}
// Brand-neutralisation (second screenshot only): makes intended brand differences invisible so what remains is UNEXPECTED.
// Text nodes containing SmartSocial/Postmill become BRANDNAME; the provider initials PO/SM become XX; logo/wordmark elements are hidden (visibility keeps layout boxes).
async function neutralise(page) {
  await page.evaluate(() => {
    const re = /smartsocial|postmill/gi;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n; const nodes = [];
    while ((n = w.nextNode())) nodes.push(n);
    for (const t of nodes) {
      const v = t.nodeValue; const tv = v.trim();
      if (tv === 'PO' || tv === 'SM') { t.nodeValue = v.replace(tv, 'XX'); continue; }
      re.lastIndex = 0;
      if (re.test(v)) { re.lastIndex = 0; t.nodeValue = v.replace(re, 'BRANDNAME'); }
    }
    const sel = ['svg[viewBox="0 0 60 60"]', 'svg[viewBox="0 0 2048 741"]', 'svg[viewBox="0 0 101 33"]', 'img[src*="/smartsocial/"]', 'img[src*="postmill"]', 'img[src*="logo"]', 'span[role=img][aria-label="SmartSocial"]', 'svg[role=img][aria-label="Postmill"]'];
    document.querySelectorAll(sel.join(',')).forEach((el) => { el.style.visibility = 'hidden'; });
  });
  await page.waitForTimeout(250);
}
module.exports = { neutralise, ROOT, BASE, FIXED_TIME, VIEWPORTS, launch, newCtx, newPage, settle, extract, authToken };
