// The browser worker against the local fixture site and whatever Chromium this machine has. Skipped where there is none.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { BROWSER_AUDIT_LIMIT_MS, BROWSER_MAX_WAIT_MS, BROWSER_TIMEOUT_MS, createBrowserClient } from '../src/browser/client.mjs';
import { findChromium } from '../src/browser/render.mjs';
import { createWorker } from '../src/browser/worker.mjs';
import { goodSite, listen } from './fixture.mjs';

const chromium = findChromium();
const opts = { skip: chromium ? false : 'no Chromium on this machine', timeout: 180_000 };
let site; let worker; let client; let sitePort;

before(async () => {
  if (!chromium) return;
  ({ server: site, port: sitePort } = await listen(goodSite));
  worker = createWorker({ executablePath: chromium, allowPrivate: ['127.0.0.1'] });
  const port = await worker.listen(0);
  client = createBrowserClient({ url: `http://127.0.0.1:${port}` });
});
after(async () => { if (worker) await worker.close(); if (site) site.close(); });

test('renders the fixture at desktop and phone size and sees what a visitor sees', opts, async () => {
  const out = await client(`http://127.0.0.1:${sitePort}/`);
  assert.deepEqual(out.errors, {});
  for (const side of ['desktop', 'mobile']) {
    const s = out[side];
    assert.ok(s.metrics.words > 100, `${side} words`);
    assert.equal(s.metrics.status, 200);
    assert.ok(s.shots.length >= 1);
    for (const shot of s.shots) { assert.equal(shot.buffer[0], 0xff); assert.equal(shot.buffer[1], 0xd8); assert.ok(shot.buffer.length > 1000); }
  }
  assert.equal(out.mobile.metrics.hasViewportMeta, true);
  assert.ok(out.desktop.axe && typeof out.desktop.axe.passes === 'number', 'axe ran in the real page');
  assert.ok(out.desktop.shots.some((x) => x.name === 'desktop-full.jpg'));
});

test('a page on a private address is never fetched, and nothing internal is read', opts, async () => {
  const hits = [];
  const secret = http.createServer((q, r) => { hits.push('secret'); r.end('INTERNAL-SECRET'); });
  await new Promise((r) => secret.listen(0, '127.0.0.1', r));
  const internal = secret.address().port;
  const evil = http.createServer((q, r) => {
    hits.push('page');
    r.writeHead(200, { 'content-type': 'text/html' });
    r.end(`<!doctype html><title>x</title><script>fetch('http://127.0.0.1:${internal}/')</script>`);
  });
  await new Promise((r) => evil.listen(0, '127.0.0.1', r));
  // No allow list: this is how the product runs. Loopback is not exempt from the proxy, so the proxy refuses it.
  const strict = createWorker({ executablePath: chromium, allowPrivate: [] });
  const wp = await strict.listen(0);
  const c = createBrowserClient({ url: `http://127.0.0.1:${wp}` });
  try {
    const out = await c(`http://127.0.0.1:${evil.address().port}/`);
    assert.deepEqual(hits, [], 'neither server was reached');
    assert.ok(out.blocked.includes('127.0.0.1'));
    // The proxy's own refusal answers 403, and a refusal is not measured as if it were the page.
    assert.equal(out.desktop, undefined);
    assert.match(out.errors.desktop, /HTTP 403/);
    assert.ok(!JSON.stringify(out).includes('INTERNAL-SECRET'));
  } finally { await strict.close(); evil.close(); secret.close(); }
});

test('a page that answers the browser with 403 or 429 is not measured as the homepage', opts, async () => {
  const body = '<!doctype html><title>Blocked</title><h1>Access denied</h1><p>' + 'You do not have permission to view this page. '.repeat(4) + '</p>';
  let status = 403;
  const refuser = http.createServer((q, r) => { r.writeHead(status, { 'content-type': 'text/html' }); r.end(body); });
  await new Promise((r) => refuser.listen(0, '127.0.0.1', r));
  try {
    for (status of [403, 429, 503]) {
      const out = await client(`http://127.0.0.1:${refuser.address().port}/`);
      assert.equal(out.desktop, undefined, `desktop ${status}`);
      assert.equal(out.mobile, undefined, `mobile ${status}`);
      assert.match(out.errors.desktop, new RegExp(`HTTP ${status}`));
      assert.match(out.errors.mobile, new RegExp(`HTTP ${status}`));
    }
  } finally { refuser.close(); }
});

test('runs Lighthouse on the fixture home page', opts, async () => {
  const out = await client(`http://127.0.0.1:${sitePort}/`, { lighthousePages: [`http://127.0.0.1:${sitePort}/`] });
  assert.equal(out.lighthouseErrors.length, 0, JSON.stringify(out.lighthouseErrors));
  const lh = out.lighthouse[0];
  assert.ok(lh.scores.performance >= 0 && lh.scores.performance <= 100);
  assert.ok(lh.scores.seo !== null);
  assert.ok(lh.metrics.length >= 3);
});

test('refuses bad input and says when the browser is busy', opts, async () => {
  const bad = await new Promise((resolve) => { const req = http.request({ host: '127.0.0.1', port: worker.server.address().port, method: 'POST', path: '/v1/render', headers: { 'content-type': 'application/json' } }, (res) => { res.resume(); resolve(res.statusCode); }); req.end('{"url":"file:///etc/passwd"}'); });
  assert.equal(bad, 400);
  assert.equal((await client.health()).ok, true);
});

test('a client with no worker address is simply off', () => { assert.equal(createBrowserClient({ url: '' }), null); });
test('the client refuses a worker that is not on this machine', () => { assert.throws(() => createBrowserClient({ url: 'http://example.com:3002' })); });

test('finds the problems on the first screen and returns their boxes', opts, async () => {
  const page = http.createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'text/html' });
    r.end(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Marks</title></head>
<body style="margin:0;font:16px sans-serif">
<h1 style="margin:12px">Marks test</h1>
<p><a id="tiny" href="/a" style="display:inline-block;width:14px;height:14px;background:#00f"></a> <button id="small" style="width:18px;height:18px"></button></p>
<p id="faint" style="color:#cccccc;background:#ffffff;margin:12px">Pale grey text that is hard to read on white.</p>
<p id="micro" style="font-size:9px;margin:12px">Tiny print about delivery terms and conditions.</p>
<img id="noalt" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="120" height="60">
<div id="wide" style="width:900px;height:30px;background:#eee"></div>
</body></html>`);
  });
  await new Promise((r) => page.listen(0, '127.0.0.1', r));
  try {
    const out = await client(`http://127.0.0.1:${page.address().port}/`);
    const kinds = (side) => (out[side].marks || []).map((m) => m.kind);
    assert.ok(kinds('mobile').includes('tap'), `mobile marks: ${kinds('mobile')}`);
    assert.ok(kinds('mobile').includes('text'));
    assert.ok(kinds('mobile').includes('overflow'));
    assert.ok(kinds('desktop').includes('alt'), `desktop marks: ${kinds('desktop')}`);
    assert.ok(kinds('desktop').includes('contrast'), 'axe contrast problem boxed');
    for (const side of ['desktop', 'mobile']) for (const m of out[side].marks) assert.ok([m.x, m.y, m.w, m.h].every(Number.isFinite) && m.w > 0 && m.h > 0 && m.y < 900);
    assert.ok(out.desktop.axe.violations.every((v) => v.targets === undefined), 'selectors are not left in the report data');
  } finally { page.close(); }
});

// A stand-in for the real worker's queue: one render at a time, in order, each taking `ms`. It records what it was asked and how many were in flight.
async function fakeWorker(ms) {
  const seen = []; let active = 0; let tail = Promise.resolve();
  const server = http.createServer((q, r) => {
    seen.push(q.url);
    const run = tail.then(async () => { active++; await new Promise((ok) => setTimeout(ok, ms)); active--; });
    tail = run.catch(() => {});
    run.then(() => { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"errors":{}}'); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { server, seen, port: server.address().port, active: () => active };
}

test('two audits sharing one worker both get their browser results: the wait for a turn is not counted against the render timeout', async () => {
  const w = await fakeWorker(250);
  // Each render takes 250 ms and the request timeout is 400 ms: sent together, the second would wait 250 and render 250, and be cut off at 400.
  const c = createBrowserClient({ url: `http://127.0.0.1:${w.port}`, timeoutMs: 400, maxWaitMs: 5_000 });
  try {
    const [a, b] = await Promise.allSettled([c('http://a.example/'), c('http://b.example/')]);
    assert.equal(a.status, 'fulfilled', a.reason && a.reason.message);
    assert.equal(b.status, 'fulfilled', b.reason && b.reason.message);
    assert.equal(w.seen.filter((u) => u === '/v1/render').length, 2);
  } finally { w.server.close(); }
});

test('a render that cannot get a turn in time gives up without sending anything the worker would still run', async () => {
  const w = await fakeWorker(400);
  const c = createBrowserClient({ url: `http://127.0.0.1:${w.port}`, timeoutMs: 5_000, maxWaitMs: 100 });
  try {
    const first = c('http://a.example/');
    const second = c('http://b.example/');
    await assert.rejects(second, /busy with another audit/);
    await first;
    await new Promise((ok) => setTimeout(ok, 500)); // long enough for an abandoned request to have been sent and run
    assert.equal(w.seen.filter((u) => u === '/v1/render').length, 1, 'only the first render ever reached the worker');
  } finally { w.server.close(); }
});

test('an audit that uses the browser may run for the longest wait plus the longest render, with a minute to finish the report', () => {
  assert.ok(BROWSER_AUDIT_LIMIT_MS >= BROWSER_MAX_WAIT_MS + BROWSER_TIMEOUT_MS + 60_000);
});
