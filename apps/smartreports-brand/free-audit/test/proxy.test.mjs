// The browser proxy is the wall between a page's scripts and the pod's own services, so it gets the same attack cases as safeFetch.
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { after, before, test } from 'node:test';
import { createGuardProxy } from '../src/browser/proxy.mjs';
import { goodSite, listen } from './fixture.mjs';

let site; let proxy; let port; const blocked = [];
before(async () => {
  ({ server: site } = await listen(goodSite));
  proxy = createGuardProxy({ allowPrivate: ['allowed.test'], lookup: async (h) => [{ address: h === 'allowed.test' || h === 'localhost' ? '127.0.0.1' : (h === 'rebind.test' ? '10.0.0.5' : '93.184.216.34'), family: 4 }], onBlocked: (h, c) => blocked.push([h, c]) });
  port = await proxy.listen();
});
after(async () => { await proxy.close(); site.close(); });

const viaProxy = (target, path = '/') => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method: 'GET', path: target + path, headers: { host: new URL(target).host } }, (res) => { let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, body: b })); });
  req.on('error', reject); req.end();
});
const connect = (target) => new Promise((resolve) => {
  const s = net.connect(port, '127.0.0.1', () => s.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`));
  let b = ''; s.on('data', (c) => { b += c; if (b.includes('\r\n\r\n')) { s.destroy(); resolve(b.split('\r\n')[0]); } }); s.on('error', () => resolve('error')); s.setTimeout(3000, () => { s.destroy(); resolve('timeout'); });
});

test('forwards plain http to a host that is allowed by name', async () => {
  // allowed.test resolves to 127.0.0.1 and the fixture listens there on its own port, which is only reachable because the host is in the list.
  const r = await viaProxy(`http://allowed.test:${site.address().port}`, '/about');
  assert.equal(r.status, 200);
  assert.match(r.body, /About us/);
});

test('refuses private, loopback and metadata addresses over http and CONNECT', async () => {
  for (const t of ['http://127.0.0.1:3001', 'http://localhost', 'http://169.254.169.254', 'http://10.0.0.5', 'http://[::1]', 'http://192.168.1.1', 'http://rebind.test']) {
    const r = await viaProxy(t, '/');
    assert.equal(r.status, 403, t);
  }
  for (const t of ['127.0.0.1:443', '169.254.169.254:443', '10.1.2.3:443', '[::1]:443', 'rebind.test:443', 'localhost:443']) assert.match(await connect(t), /403/, t);
  assert.ok(blocked.length >= 10);
});

test('refuses ports that are not web ports, even on public hosts', async () => {
  assert.match(await connect('public.test:22'), /403/);
  assert.match(await connect('public.test:3001'), /403/);
  assert.equal((await viaProxy('http://public.test:6379')).status, 403);
});

test('refuses non-http absolute URLs and malformed CONNECT lines', async () => {
  assert.equal((await viaProxy('ftp://example.com')).status, 403);
  assert.match(await connect('no-port'), /400/);
});

test('the product never opens the guard: with no allow list a fixture host is refused', async () => {
  const strict = createGuardProxy({ lookup: async () => [{ address: '127.0.0.1', family: 4 }] });
  const p = await strict.listen();
  const status = await new Promise((resolve) => { const req = http.request({ host: '127.0.0.1', port: p, path: `http://127.0.0.1:${site.address().port}/`, headers: { host: '127.0.0.1' } }, (res) => { res.resume(); resolve(res.statusCode); }); req.end(); });
  assert.equal(status, 403);
  await strict.close();
});
