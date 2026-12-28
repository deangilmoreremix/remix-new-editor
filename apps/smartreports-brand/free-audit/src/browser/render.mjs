// Drives headless Chromium (through playwright-core, with the browser the image or machine provides) over one page, at desktop and phone size:
// screenshots, what a visitor actually sees once scripts have run, console errors, page weight, phone layout problems, and an axe-core run in the
// real page (which, unlike the jsdom run, can measure colour contrast). Runs inside the browser worker, never in the gateway process.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
let axeSource = null;
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const VIEWPORTS = {
  desktop: { viewport: { width: 1366, height: 768 }, isMobile: false },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, userAgent: MOBILE_UA },
};
const FULL_PAGE_MAX = 5000; // pixels: a very long page is cut here so the picture stays a sensible size

/** The Chromium to drive: CHROMIUM_PATH, a system install, or one Playwright installed. Null when there is none. */
export function findChromium(env = process.env) {
  const cands = [env.CHROMIUM_PATH, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'];
  const base = env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  try { for (const d of readdirSync(base)) if (/^chromium-\d+$/.test(d)) cands.push(join(base, d, 'chrome-linux64', 'chrome'), join(base, d, 'chrome-linux', 'chrome')); } catch { /* none there */ }
  return cands.find((p) => p && existsSync(p)) || null;
}

/** Starts Chromium behind the guarded proxy, with a debugging port Lighthouse can attach to. It gets no environment beyond what it needs. */
export function launchBrowser({ executablePath, proxyPort, debugPort }) {
  return chromium.launch({
    executablePath, headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--disable-extensions', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--disable-background-networking',
      `--proxy-server=http://127.0.0.1:${proxyPort}`, '--proxy-bypass-list=<-loopback>', ...(debugPort ? [`--remote-debugging-port=${debugPort}`] : [])],
    env: { PATH: process.env.PATH || '/usr/bin:/bin', HOME: tmpdir(), LANG: 'C.UTF-8', FONTCONFIG_PATH: process.env.FONTCONFIG_PATH || '/etc/fonts' },
  });
}

async function measure(page, mobile, size) {
  return page.evaluate(([isMobile, deviceWidth]) => {
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const text = ((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').trim();
    const out = {
      words: (text.match(/\S+/g) || []).length,
      height: document.documentElement.scrollHeight,
      // Against the device width, not innerWidth: on a phone Chromium widens the layout viewport to fit wide content, so innerWidth would grow with it.
      overflowX: Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0) > deviceWidth + 1,
      hasViewportMeta: Boolean(document.querySelector('meta[name="viewport"]')),
      title: document.title,
    };
    if (!isMobile) {
      const ctas = [...document.querySelectorAll('a[href],button,[role=button]')].filter((el) => { const r = el.getBoundingClientRect(); return visible(el) && r.top >= 0 && r.bottom <= window.innerHeight; });
      out.ctaAboveFold = ctas.some((el) => /\b(book|call|contact|get|quote|buy|start|schedule|free|sign|order|request|shop|try|demo|appointment|estimate)\b/i.test(el.textContent || el.getAttribute('aria-label') || ''));
    }
    if (isMobile) {
      const targets = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button]')].slice(0, 400).filter(visible);
      out.tapTargets = targets.length;
      out.smallTapTargets = targets.filter((el) => { const r = el.getBoundingClientRect(); return r.width < 24 || r.height < 24; }).length;
      const texts = [...document.querySelectorAll('p,li,span,a,td,label')].slice(0, 800).filter((el) => visible(el) && el.childElementCount === 0 && (el.textContent || '').trim().length > 3);
      out.tinyText = texts.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12).length;
    }
    return out;
  }, [mobile, size.width]);
}

/** Where the problems are on the first screen, in page coordinates, so the screenshot can be marked up. Capped and cheap: nothing here changes the page. */
async function collectMarks(page, mobile, size) {
  return page.evaluate(([isMobile, vw, vh]) => {
    const sx = window.scrollX; const sy = window.scrollY;
    const out = [];
    const visible = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) !== 0; };
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + sx), y: Math.round(r.top + sy), w: Math.round(r.width), h: Math.round(r.height) }; };
    const inFold = (b) => b.y < vh && b.y + b.h > 0 && b.w >= 8 && b.h >= 8 && b.w * b.h < vw * vh * 0.4;
    const add = (kind, label, el) => { if (out.length >= 40 || !visible(el)) return; const b = box(el); if (inFold(b)) out.push({ kind, label, ...b }); };
    document.querySelectorAll('img:not([alt])').forEach((el) => add('alt', 'A picture with no text description (alt text)', el));
    if (isMobile) {
      document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 24 || r.height < 24) add('tap', `Too small to tap comfortably (${Math.round(r.width)}×${Math.round(r.height)} px)`, el);
      });
      document.querySelectorAll('p,li,span,a,td,label').forEach((el) => {
        if (el.childElementCount === 0 && (el.textContent || '').trim().length > 3 && parseFloat(getComputedStyle(el).fontSize) < 12) add('text', 'Text smaller than 12 px', el);
      });
      let over = 0;
      document.querySelectorAll('body *').forEach((el) => {
        if (over >= 3) return;
        const r = el.getBoundingClientRect();
        if (r.right > vw + 1 && r.width < vw * 3 && visible(el)) { add('overflow', 'Wider than the screen, so visitors scroll sideways', el); over++; }
      });
    }
    return out;
  }, [mobile, size.width, size.height]);
}

/** Boxes for the elements axe found with poor colour contrast (selectors from axe), on the first screen. */
async function contrastMarks(page, selectors) {
  return page.evaluate((sels) => {
    const vh = window.innerHeight; const vw = window.innerWidth; const out = [];
    for (const sel of sels) {
      let el = null; try { el = document.querySelector(sel); } catch { el = null; }
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 8 && r.height >= 8 && r.top < vh && r.bottom > 0 && r.width * r.height < vw * vh * 0.4) out.push({ kind: 'contrast', label: 'Text is hard to read against its background', x: Math.round(r.left + window.scrollX), y: Math.round(r.top + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) });
    }
    return out;
  }, selectors).catch(() => []);
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
  // Walk down the page once so lazily loaded images appear in the picture, then back to the top.
  await page.evaluate(async () => {
    const max = Math.min(document.documentElement.scrollHeight, 6000);
    for (let y = 0; y < max; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 90)); }
    window.scrollTo(0, 0);
  }).catch(() => {});
  await page.waitForTimeout(250);
}

/** Renders the page at one size. Returns { finalUrl, metrics, shots: [{ name, buffer }], axe? } or throws. */
async function renderOne(browser, url, kind, { withAxe, timeoutMs }) {
  const spec = VIEWPORTS[kind];
  const ctx = await browser.newContext({ viewport: spec.viewport, isMobile: spec.isMobile, hasTouch: spec.isMobile, userAgent: spec.userAgent, deviceScaleFactor: 1, ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: false });
  try {
    const page = await ctx.newPage();
    const seen = { requests: 0, bytes: 0, failed: 0, consoleErrors: [], pageErrors: 0 };
    page.on('response', (r) => { seen.requests++; seen.bytes += Number(r.headers()['content-length'] || 0); });
    page.on('requestfailed', () => { seen.failed++; });
    page.on('console', (m) => { if (m.type() === 'error' && seen.consoleErrors.length < 5) seen.consoleErrors.push(m.text().slice(0, 160)); });
    page.on('pageerror', () => { seen.pageErrors++; });
    const resp = await page.goto(url, { waitUntil: 'load', timeout: timeoutMs });
    const status = resp ? resp.status() : null;
    // goto resolves for a 403 or 429 too. What a refusal page shows is not the business's homepage, so it is not measured, scored or run through axe:
    // the error becomes the "could not be opened in the browser" note instead.
    if (status !== null && status >= 400) throw new Error(`The site answered the browser with HTTP ${status}, so the page was not measured`);
    await settle(page);
    const metrics = { ...(await measure(page, spec.isMobile, spec.viewport)), ...seen, status };
    let marks = [];
    try { marks = await collectMarks(page, spec.isMobile, spec.viewport); } catch { marks = []; }
    const shots = [{ name: `${kind}-fold.jpg`, label: kind === 'desktop' ? 'Desktop, first screen' : 'Phone, first screen', width: spec.viewport.width, buffer: await page.screenshot({ type: 'jpeg', quality: 72 }) }];
    const clip = { x: 0, y: 0, width: spec.viewport.width, height: Math.min(metrics.height, FULL_PAGE_MAX) };
    if (metrics.height > spec.viewport.height + 80) shots.push({ name: `${kind}-full.jpg`, label: kind === 'desktop' ? 'Desktop, full page' : 'Phone, full page', width: spec.viewport.width, cut: metrics.height > FULL_PAGE_MAX, buffer: await page.screenshot({ type: 'jpeg', quality: 60, fullPage: true, clip }) });
    let axe = null;
    if (withAxe) {
      try {
        axeSource ||= readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
        await page.evaluate(axeSource); // evaluated through the debugger, so the page's own content policy cannot stop it
        axe = await page.evaluate(async () => {
          const r = await window.axe.run(document, { resultTypes: ['violations', 'passes'], iframes: false });
          return {
            passes: r.passes.length,
            violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, count: v.nodes.length, targets: v.id === 'color-contrast' ? v.nodes.slice(0, 12).map((n) => n.target[0]).filter((t) => typeof t === 'string') : undefined, sample: v.id === 'color-contrast' ? v.nodes.slice(0, 4).map((n) => ({ target: n.target.join(' ').slice(0, 80), ratio: n.any[0] && n.any[0].data ? n.any[0].data.contrastRatio : null, needs: n.any[0] && n.any[0].data ? n.any[0].data.expectedContrastRatio : null })) : undefined })),
          };
        });
      } catch { /* the page may not allow it; the jsdom result stays */ }
    }
    if (axe) {
      const cc = axe.violations.find((v) => v.id === 'color-contrast');
      if (cc && cc.targets && cc.targets.length) marks = marks.concat(await contrastMarks(page, cc.targets));
      axe.violations.forEach((v) => { delete v.targets; });
    }
    return { finalUrl: page.url(), metrics, shots, axe, marks };
  } finally { await ctx.close().catch(() => {}); }
}

/** Renders at desktop and phone size. A failure at one size is reported and does not stop the other. */
export async function renderBoth(browser, url, { timeoutMs = 30_000 } = {}) {
  const out = { errors: {} };
  for (const kind of ['desktop', 'mobile']) {
    try { out[kind] = await renderOne(browser, url, kind, { withAxe: kind === 'desktop', timeoutMs }); } catch (e) { out.errors[kind] = String(e.message || e).split('\n')[0].slice(0, 160); }
  }
  return out;
}

/**
 * A light pass for comparing speed and phone layout between sites: no screenshots, no axe, no Lighthouse. Desktop: how long the load event took, how many bytes
 * came over the network (the browser's own transfer sizes) and how many requests the first page made. Phone: viewport tag, sideways overflow, tap-target size and
 * tiny text. One load each, so the figures are a single sample, not an average.
 */
async function probeOne(browser, url, kind, { timeoutMs }) {
  const spec = VIEWPORTS[kind];
  const ctx = await browser.newContext({ viewport: spec.viewport, isMobile: spec.isMobile, hasTouch: spec.isMobile, userAgent: spec.userAgent, deviceScaleFactor: 1, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  try {
    const page = await ctx.newPage();
    const seen = { requests: 0, bytes: 0 };
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    cdp.on('Network.requestWillBeSent', (e) => { if (!String((e.request && e.request.url) || '').startsWith('data:')) seen.requests++; });
    cdp.on('Network.loadingFinished', (e) => { seen.bytes += Number(e.encodedDataLength || 0); });
    const started = Date.now();
    const resp = await page.goto(url, { waitUntil: 'load', timeout: timeoutMs });
    const status = resp ? resp.status() : null;
    if (status !== null && status >= 400) throw new Error(`The site answered the browser with HTTP ${status}, so the page was not measured`);
    const fallbackMs = Date.now() - started;
    const loadMs = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return n && n.loadEventEnd > 0 ? Math.round(n.loadEventEnd) : null; }).catch(() => null);
    await page.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {});
    const out = { finalUrl: page.url(), status, loadMs: loadMs === null ? fallbackMs : loadMs, bytes: seen.bytes, requests: seen.requests };
    if (spec.isMobile) {
      const m = await measure(page, true, spec.viewport);
      Object.assign(out, { hasViewportMeta: m.hasViewportMeta, overflowX: m.overflowX, tapTargets: m.tapTargets, smallTapTargets: m.smallTapTargets, tinyText: m.tinyText });
    }
    return out;
  } finally { await ctx.close().catch(() => {}); }
}

/** probeOne at both sizes. A failure at one size is reported and does not stop the other. */
export async function probeBoth(browser, url, { timeoutMs = 12_000 } = {}) {
  const out = { errors: {} };
  for (const kind of ['desktop', 'mobile']) {
    try { out[kind] = await probeOne(browser, url, kind, { timeoutMs }); } catch (e) { out.errors[kind] = String(e.message || e).split('\n')[0].slice(0, 160); }
  }
  return out;
}

/**
 * Prints one finished report page (HTML text this service built itself) to PDF. The page is shown with its script off and every request except data:
 * pictures refused, so it can only draw what it already contains; nothing is fetched, and the guarded proxy is never asked. A4, the page's own print
 * styles, background colours kept, and "page n of m" in the foot. Returns a Buffer.
 */
export async function printPdf(browser, html, { timeoutMs = 25_000 } = {}) {
  const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block', acceptDownloads: false });
  try {
    await context.route('**/*', (route) => (/^(data|about):/i.test(route.request().url()) ? route.continue() : route.abort()));
    const page = await context.newPage();
    await page.setContent(String(html), { waitUntil: 'load', timeout: timeoutMs });
    await page.emulateMedia({ media: 'print' });
    return await page.pdf({
      format: 'A4', printBackground: true, margin: { top: '16mm', bottom: '18mm', left: '14mm', right: '14mm' },
      displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: '<div style="font:8px Arial,sans-serif;color:#71717a;width:100%;text-align:center"><span class="pageNumber"></span> of <span class="totalPages"></span></div>',
    });
  } finally { await context.close().catch(() => {}); }
}
