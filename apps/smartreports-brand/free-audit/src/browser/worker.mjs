// The browser worker: a small local HTTP service that renders pages in headless Chromium and runs Lighthouse on them.
//
//   POST /v1/render  { url, lighthousePages?: [url, ...] }  ->  { desktop, mobile, errors, lighthouse: [...], lighthouseErrors: [...], blocked: [...] }
//   POST /v1/probe   { url }                                 ->  { desktop, mobile, errors, blocked }   (speed and phone layout only, for comparing sites)
//   POST /v1/pdf    { html }                         ->  { pdf: <base64> }   (a finished report page printed to PDF; the page cannot load anything, its script is off)
//   GET  /health     -> { ok: true, chromium: true|false }
//
// It is meant to run as its own process under a different user from the gateway, with no secrets in its environment (start.sh does that): Chromium
// needs --no-sandbox in a container, so a hostile page that broke out of the browser would land in a process that holds nothing worth taking.
// Every request the browser makes goes through the guarded proxy (proxy.mjs), so a page cannot reach the pod's own services or the private network.
// Jobs run one at a time; a few can wait, the rest are refused with 503.
import http from 'node:http';
import net from 'node:net';
import { pathToFileURL } from 'node:url';
import { createGuardProxy } from './proxy.mjs';
import { findChromium, launchBrowser, printPdf, probeBoth, renderBoth } from './render.mjs';
import { runLighthouse } from './lighthouse.mjs';

const MAX_BODY = 8 * 1024;
const MAX_PDF_BODY = 12 * 1024 * 1024; // a report page with its pictures embedded
const PDF_BUDGET_MS = 60_000;
const MAX_LIGHTHOUSE_PAGES = 3;

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

const asWebUrl = (u) => { try { const x = new URL(String(u)); return x.protocol === 'http:' || x.protocol === 'https:' ? x.href : null; } catch { return null; } };

/**
 * Builds the worker. Options: executablePath (default: findChromium()), allowPrivate and lookup (tests only, passed to the proxy), maxWaiting,
 * budgetMs (the most one job may take, Lighthouse included), render and lighthouse (replacements for tests).
 */
export function createWorker({ executablePath = findChromium(), allowPrivate = false, lookup, maxWaiting = 4, budgetMs = 200_000, render = renderBoth, probe = probeBoth, probeBudgetMs = 45_000, lighthouse = runLighthouse, print = printPdf, pdfBudgetMs = PDF_BUDGET_MS } = {}) {
  let proxy = null;
  let proxyPort = 0;
  let waiting = 0;
  let tail = Promise.resolve();
  const blocked = new Set();

  async function ensureProxy() {
    if (proxy) return;
    proxy = createGuardProxy({ allowPrivate, lookup, onBlocked: (host, code) => { if ((code === 'BLOCKED_ADDRESS' || code === 'BLOCKED_PORT') && blocked.size < 20) blocked.add(String(host).slice(0, 80)); } });
    proxyPort = await proxy.listen();
  }

  async function job(url, lighthousePages) {
    await ensureProxy();
    blocked.clear();
    const deadline = Date.now() + budgetMs;
    const debugPort = await freePort();
    const browser = await launchBrowser({ executablePath, proxyPort, debugPort });
    const killer = setTimeout(() => { browser.close().catch(() => {}); }, budgetMs + 5_000);
    killer.unref();
    try {
      const out = await render(browser, url, { timeoutMs: 30_000 });
      const shots = (side) => (out[side] ? { ...out[side], shots: out[side].shots.map(({ buffer, ...s }) => ({ ...s, b64: buffer.toString('base64') })) } : undefined);
      const result = { desktop: shots('desktop'), mobile: shots('mobile'), errors: out.errors, lighthouse: [], lighthouseErrors: [] };
      for (const page of lighthousePages) {
        const left = deadline - Date.now();
        if (left < 25_000) { result.lighthouseErrors.push({ url: page, message: 'Skipped: the time budget for this audit was used up.' }); continue; }
        try { result.lighthouse.push({ ...(await lighthouse(page, { port: debugPort, maxWaitMs: Math.min(40_000, left - 10_000) })), requestedUrl: page }); } catch (e) { result.lighthouseErrors.push({ url: page, message: String(e.message || e).split('\n')[0].slice(0, 160) }); }
      }
      result.blocked = [...blocked];
      return result;
    } finally { clearTimeout(killer); await browser.close().catch(() => {}); }
  }

  async function probeJob(url) {
    await ensureProxy();
    blocked.clear();
    const browser = await launchBrowser({ executablePath, proxyPort });
    const killer = setTimeout(() => { browser.close().catch(() => {}); }, probeBudgetMs);
    killer.unref();
    try {
      const out = await probe(browser, url, { timeoutMs: 12_000 });
      return { desktop: out.desktop, mobile: out.mobile, errors: out.errors, blocked: [...blocked] };
    } finally { clearTimeout(killer); await browser.close().catch(() => {}); }
  }

  // A finished report page printed to PDF. The page is handed over as text; it is given no network and no script, so it can only draw what it contains.
  async function pdfJob(html) {
    await ensureProxy();
    const browser = await launchBrowser({ executablePath, proxyPort });
    const killer = setTimeout(() => { browser.close().catch(() => {}); }, pdfBudgetMs);
    killer.unref();
    try { return { pdf: (await print(browser, html, { timeoutMs: Math.min(30_000, pdfBudgetMs - 5_000) })).toString('base64') }; } finally { clearTimeout(killer); await browser.close().catch(() => {}); }
  }

  function enqueue(url, lighthousePages, kind = 'render', html = '') {
    waiting++;
    const run = tail.then(() => (kind === 'pdf' ? pdfJob(html) : kind === 'probe' ? probeJob(url) : job(url, lighthousePages)));
    tail = run.catch(() => {}).finally(() => { waiting--; });
    return run;
  }

  const send = (res, status, body) => { const s = JSON.stringify(body); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(s), 'Cache-Control': 'no-store' }); res.end(s); };

  const server = http.createServer((req, res) => {
    const path = new URL(req.url, 'http://worker').pathname;
    if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true, chromium: Boolean(executablePath) });
    if (req.method !== 'POST' || (path !== '/v1/render' && path !== '/v1/probe' && path !== '/v1/pdf')) return send(res, 404, { error: 'NOT_FOUND' });
    const isProbe = path === '/v1/probe';
    const isPdf = path === '/v1/pdf';
    const limit = isPdf ? MAX_PDF_BODY : MAX_BODY;
    if (!executablePath) return send(res, 503, { error: 'NO_BROWSER', message: 'Chromium is not installed on this machine.' });
    const chunks = [];
    let size = 0;
    let over = false;
    req.on('data', (c) => { size += c.length; if (size > limit) over = true; else chunks.push(c); });
    req.on('end', async () => {
      if (over) return send(res, 413, { error: 'TOO_LARGE' });
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, { error: 'BAD_REQUEST' }); }
      if (isPdf) {
        if (!body || typeof body.html !== 'string' || !body.html.trim()) return send(res, 400, { error: 'BAD_REQUEST', message: 'No page to print.' });
        if (waiting > maxWaiting) return send(res, 503, { error: 'BUSY', message: 'The browser is busy.' });
        try { return send(res, 200, await enqueue('', [], 'pdf', body.html)); } catch (e) { return send(res, 500, { error: 'PDF_FAILED', message: String(e.message || e).split('\n')[0].slice(0, 200) }); }
      }
      const url = asWebUrl(body && body.url);
      if (!url) return send(res, 400, { error: 'BAD_URL' });
      const pages = (Array.isArray(body.lighthousePages) ? body.lighthousePages : []).map(asWebUrl).filter(Boolean).slice(0, MAX_LIGHTHOUSE_PAGES);
      if (waiting > maxWaiting) return send(res, 503, { error: 'BUSY', message: 'The browser is busy.' });
      try { send(res, 200, await enqueue(url, isProbe ? [] : pages, isProbe ? 'probe' : 'render')); } catch (e) { send(res, 500, { error: 'RENDER_FAILED', message: String(e.message || e).split('\n')[0].slice(0, 160) }); }
    });
    req.on('error', () => {});
  });

  return {
    server,
    listen: (port = 0, host = '127.0.0.1') => new Promise((resolve) => server.listen(port, host, () => resolve(server.address().port))),
    close: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(() => r())); if (proxy) await proxy.close(); },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.env.BROWSER_WORKER_PORT || 3002);
  const w = createWorker();
  w.listen(port).then((p) => console.log(`[browser-worker] listening on 127.0.0.1:${p}${findChromium() ? '' : ' (no Chromium found)'}`));
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { w.close().finally(() => process.exit(0)); });
}
