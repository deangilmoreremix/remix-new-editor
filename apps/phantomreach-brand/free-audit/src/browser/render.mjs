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

async function measure(page, mobile) {
  return page.evaluate((isMobile) => {
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const text = ((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').trim();
    const out = {
      words: (text.match(/\S+/g) || []).length,
      height: document.documentElement.scrollHeight,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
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
  }, mobile);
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
    await settle(page);
    const metrics = { ...(await measure(page, spec.isMobile)), ...seen, status: resp ? resp.status() : null };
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
            violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, count: v.nodes.length, sample: v.id === 'color-contrast' ? v.nodes.slice(0, 4).map((n) => ({ target: n.target.join(' ').slice(0, 80), ratio: n.any[0] && n.any[0].data ? n.any[0].data.contrastRatio : null, needs: n.any[0] && n.any[0].data ? n.any[0].data.expectedContrastRatio : null })) : undefined })),
          };
        });
      } catch { /* the page may not allow it; the jsdom result stays */ }
    }
    return { finalUrl: page.url(), metrics, shots, axe };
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
