// The browser worker against the local fixture site and whatever Chromium this machine has. Skipped where there is none.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { createBrowserClient } from '../src/browser/client.mjs';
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
    assert.equal(out.desktop.metrics.status, 403);
    assert.ok(!JSON.stringify(out.desktop.metrics).includes('INTERNAL-SECRET'));
  } finally { await strict.close(); evil.close(); secret.close(); }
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
