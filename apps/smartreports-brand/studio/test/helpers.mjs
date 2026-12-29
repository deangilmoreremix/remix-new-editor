// Test helpers: a jsdom "host page" to mount the studio into, and (for the flow tests) the REAL pod routes behind a fake same-origin API, so the screens are
// checked against the true shapes of the service's answers. No network beyond 127.0.0.1.
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
function loadJsdom() {
  try { return require('jsdom'); } catch { return createRequire(new URL('../../free-audit/package.json', import.meta.url))('jsdom'); }
}
export const { JSDOM } = loadJsdom();

export const API = '/api/smartreports/v1';
export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** Waits until fn() is truthy (the screens fetch and draw in steps). */
export async function until(fn, what = 'the page', ms = 8000) {
  const t0 = Date.now();
  for (;;) {
    let v; try { v = fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await tick(15);
  }
}

/** A host page with some chrome of its own, a mount element, and watchers on everything the studio could leave behind. */
export function hostPage() {
  const dom = new JSDOM('<!doctype html><html lang="en"><head><title>Host app</title><link rel="stylesheet" href="/host.css"></head><body class="host-body"><header id="host-chrome">Host menu</header><div id="root" class="host-root"></div><footer id="host-foot">Host footer</footer></body></html>', { url: 'https://app.example/studios/smartreports?x=1#top', pretendToBeVisual: true });
  const win = dom.window; const doc = win.document;
  win.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {};
  win.HTMLElement.prototype.focus = win.HTMLElement.prototype.focus || function focus() {};
  const saved = [];
  win.HTMLAnchorElement.prototype.click = function click() { saved.push({ download: this.getAttribute('download'), href: this.getAttribute('href') }); };
  win.print = () => { win.__printed = (win.__printed || 0) + 1; };

  const listeners = new Map(); // "target:type" -> net count of listeners added outside the mount element
  const note = (name, target) => {
    const add = target.addEventListener.bind(target); const remove = target.removeEventListener.bind(target);
    target.addEventListener = (type, fn, o) => { listeners.set(`${name}:${type}`, (listeners.get(`${name}:${type}`) || 0) + 1); return add(type, fn, o); };
    target.removeEventListener = (type, fn, o) => { listeners.set(`${name}:${type}`, (listeners.get(`${name}:${type}`) || 0) - 1); return remove(type, fn, o); };
  };
  note('window', win); note('document', doc); note('body', doc.body); note('html', doc.documentElement); note('host-chrome', doc.getElementById('host-chrome'));

  const pending = new Set();
  const setT = win.setTimeout.bind(win); const clearT = win.clearTimeout.bind(win);
  win.setTimeout = (fn, ms, ...a) => { let id; id = setT((...x) => { pending.delete(id); fn(...x); }, ms, ...a); pending.add(id); return id; };
  win.clearTimeout = (id) => { pending.delete(id); clearT(id); };
  const setI = win.setInterval.bind(win); const clearI = win.clearInterval.bind(win);
  win.setInterval = (fn, ms, ...a) => { const id = setI(fn, ms, ...a); pending.add(id); return id; };
  win.clearInterval = (id) => { pending.delete(id); clearI(id); };

  const outside = () => ({ head: doc.head.outerHTML, chrome: doc.getElementById('host-chrome').outerHTML, foot: doc.getElementById('host-foot').outerHTML, bodyClass: doc.body.className, htmlClass: doc.documentElement.className, bodyKids: [...doc.body.children].filter((e) => e.id !== 'root').map((e) => e.outerHTML) });
  const netListeners = () => [...listeners.entries()].filter(([, n]) => n !== 0);
  return { dom, win, doc, root: doc.getElementById('root'), saved, pending, outside, netListeners, text: () => doc.getElementById('root').textContent };
}

export const buttonByText = (root, text) => [...root.querySelectorAll('button, a')].find((b) => b.textContent.trim() === text);
export const buttonsByText = (root, text) => [...root.querySelectorAll('button, a')].filter((b) => b.textContent.trim() === text);

/** A fake fetch that logs every call and answers from a function. Returns Node Responses. */
export function loggedFetch(answer) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const headers = {}; new Headers(init.headers || {}).forEach((v, k) => { headers[k] = v; });
    calls.push({ url: String(url), method: init.method || 'GET', headers, body: init.body });
    return answer(String(url), init, headers);
  };
  fn.calls = calls;
  return fn;
}
export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The real pod routes on 127.0.0.1, with a finished audit made from the free-audit fixture site. `mutate` can change the report first (hostile text). */
export async function startPod({ mutate, marketRun, speak = null, keys = null } = {}) {
  const fa = new URL('../../free-audit/', import.meta.url);
  const { runAudit } = await import(new URL('src/audit.mjs', fa));
  const { createFreeAuditRoutes, createJobStore } = await import(new URL('src/routes.mjs', fa));
  const { goodSite, listen } = await import(new URL('test/fixture.mjs', fa));
  const sharp = (await import(new URL('node_modules/sharp/lib/index.js', fa))).default;
  const NOW = Date.parse('2026-06-01T12:00:00Z');
  const { server: site, port: sitePort } = await listen(goodSite);
  const report = await runAudit(`http://127.0.0.1:${sitePort}/`, {
    now: () => NOW, allowPrivate: ['127.0.0.1'], publicApi: false,
    probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 9e9).toISOString(), issuer: 'T' }), rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
  });
  report.screenshots = [{ name: 'desktop-fold.jpg', label: 'Desktop, first screen' }];
  if (mutate) mutate(report);
  const shot = await sharp({ create: { width: 320, height: 200, channels: 3, background: '#e8eef5' } }).jpeg().toBuffer();
  const dir = mkdtempSync(join(tmpdir(), 'sr-studio-'));
  const store = createJobStore({ dir, now: () => NOW, run: async (u, o) => { o.saveAsset('desktop-fold.jpg', shot, 'image/jpeg'); return structuredClone(report); } });
  const routes = createFreeAuditRoutes({ store, now: () => NOW, speak, keys, ...(marketRun ? { marketRun } : {}) });
  // One finished audit, owned by 'me', for the tests that start from an existing one.
  const first = store.submit('me', `http://127.0.0.1:${sitePort}/`);
  for (let i = 0; i < 400 && store.get('me', first.id).status !== 'done'; i++) await tick(20);
  const seen = [];
  const web = http.createServer((req, res) => {
    const sub = String(req.headers['x-test-user'] || 'me');
    seen.push({ method: req.method, url: req.url, sub, key: req.headers['x-openai-key'] || '' });
    if (!routes.handle(req, res, { sub })) { res.writeHead(404); res.end(); }
  });
  const port = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
  const pod = `http://127.0.0.1:${port}/_gate/free-audit`;
  const toPod = (url) => {
    const u = String(url);
    if (u === `${API}/ai-config`) return `${pod}/ai-config`;
    return u.replace(API, `${pod}/api`);
  };
  /** The same-origin API the studio sees: its paths are mapped to the pod's, as the Netlify function does. */
  function apiFetch({ user = 'me', log = [] } = {}) {
    return loggedFetch(async (url, init, headers) => {
      log.push({ url, headers });
      return fetch(toPod(url), { ...init, headers: { ...(init.headers || {}), 'x-test-user': user } });
    });
  }
  return { report, store, routes, seen, apiFetch, dir, sitePort, close: async () => { web.close(); site.close(); rmSync(dir, { recursive: true, force: true }); } };
}
