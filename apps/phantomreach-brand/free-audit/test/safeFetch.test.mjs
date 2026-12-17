import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { after, before, describe, it } from 'node:test';
import { FetchError, isPrivateAddress, resolveHost, safeFetch } from '../src/safeFetch.mjs';
import { goodSite, listen } from './fixture.mjs';

const refuses = (promise, code) => assert.rejects(promise, (e) => e instanceof FetchError && e.code === code, `expected ${code}`);

describe('isPrivateAddress', () => {
  const blocked = ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '192.0.2.5',
    '::1', '::', 'fe80::1', 'fd12:3456::1', 'fc00::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1', '::ffff:a9fe:a9fe', 'not-an-ip', ''];
  const open = ['8.8.8.8', '1.1.1.1', '93.184.216.34', '172.15.0.1', '172.32.0.1', '2606:4700:4700::1111', '2a00:1450:4009:81f::200e'];
  for (const ip of blocked) it(`blocks ${ip || '(empty)'}`, () => assert.equal(isPrivateAddress(ip), true));
  for (const ip of open) it(`allows ${ip}`, () => assert.equal(isPrivateAddress(ip), false));
});

describe('safeFetch refuses to leave the public internet', () => {
  it('rejects the Phantom Reach server and other local addresses', async () => {
    await refuses(safeFetch('http://127.0.0.1:3001/api/settings/data-sources'), 'BLOCKED_PORT');
    await refuses(safeFetch('http://127.0.0.1/'), 'BLOCKED_ADDRESS');
    await refuses(safeFetch('http://[::1]/'), 'BLOCKED_ADDRESS');
    await refuses(safeFetch('http://localhost/'), 'BLOCKED_ADDRESS');
    await refuses(safeFetch('http://0.0.0.0/'), 'BLOCKED_ADDRESS');
    await refuses(safeFetch('http://2130706433/'), 'BLOCKED_ADDRESS'); // 127.0.0.1 as one number
    await refuses(safeFetch('http://0x7f.1/'), 'BLOCKED_ADDRESS');
  });
  it('rejects the cloud metadata service and private networks', async () => {
    await refuses(safeFetch('http://169.254.169.254/latest/meta-data/'), 'BLOCKED_ADDRESS');
    await refuses(safeFetch('http://10.0.0.5/'), 'BLOCKED_ADDRESS');
    await refuses(safeFetch('https://192.168.1.1/'), 'BLOCKED_ADDRESS');
  });
  it('rejects a public-looking name that resolves to a private address', async () => {
    const lookup = async () => [{ address: '10.0.0.7', family: 4 }];
    await refuses(safeFetch('https://innocent.example/', { lookup }), 'BLOCKED_ADDRESS');
    await refuses(resolveHost('innocent.example', { lookup: async () => [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }] }), 'BLOCKED_ADDRESS'); // one bad answer is enough
  });
  it('rejects odd schemes, credentials and ports', async () => {
    await refuses(safeFetch('file:///etc/passwd'), 'BAD_URL');
    await refuses(safeFetch('ftp://example.com/'), 'BAD_URL');
    await refuses(safeFetch('gopher://example.com/'), 'BAD_URL');
    await refuses(safeFetch('http://user:pw@example.com/'), 'BAD_URL');
    await refuses(safeFetch('http://example.com:22/'), 'BLOCKED_PORT');
    await refuses(safeFetch('http://example.com:6379/'), 'BLOCKED_PORT');
    await refuses(safeFetch('not a url'), 'BAD_URL');
  });
});

describe('safeFetch on a local fixture (allowed by name only)', () => {
  let site;
  let port;
  before(async () => { ({ server: site, port } = await listen(goodSite)); });
  after(() => site.close());

  it('fetches a page, decodes it and reports timing', async () => {
    const r = await safeFetch(`http://127.0.0.1:${port}/`, { allowPrivate: ['127.0.0.1'] });
    assert.equal(r.status, 200);
    assert.match(r.text, /Austin/);
    assert.ok(r.ms >= 0);
  });
  it('re-checks every redirect: a hop to the metadata address is refused even if the first host was allowed', async () => {
    await refuses(safeFetch(`http://127.0.0.1:${port}/to-metadata`, { allowPrivate: ['127.0.0.1'] }), 'BLOCKED_ADDRESS');
  });
  it('can return the redirect itself instead of following it', async () => {
    const r = await safeFetch(`http://127.0.0.1:${port}/to-metadata`, { allowPrivate: ['127.0.0.1'], followRedirects: false });
    assert.equal(r.status, 302);
    assert.match(String(r.headers.location), /169\.254\.169\.254/);
  });
  it('stops reading a body at maxBytes', async () => {
    const r = await safeFetch(`http://127.0.0.1:${port}/`, { allowPrivate: ['127.0.0.1'], maxBytes: 500 });
    assert.equal(r.truncated, true);
    assert.ok(r.body.length <= 500);
  });
});

describe('safeFetch and compressed bodies', () => {
  const html = (n) => `<html><head><title>Big page</title></head><body>${'<p>Plumbing in Austin, fast and friendly.</p>'.repeat(n)}</body></html>`;
  const good = zlib.gzipSync(html(20));
  const big = zlib.gzipSync(html(150_000)); // about 6.6 MB of HTML in a few KB
  const goodGz = good.subarray(0, good.length);
  let site;
  let port;
  before(async () => {
    ({ server: site, port } = await listen((p) => http.createServer((req, res) => {
      const path = new URL(req.url, `http://127.0.0.1:${p}`).pathname;
      const send = (body, enc = 'gzip') => { res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': enc }); res.end(req.method === 'HEAD' ? undefined : body); };
      if (path === '/ok') return send(goodGz);
      if (path === '/big') return send(big);
      if (path === '/garbage') return send(Buffer.from('this is not gzip data at all'));
      if (path === '/cut') return send(good.subarray(0, Math.floor(good.length * 0.6)));
      if (path === '/br-garbage') return send(Buffer.from('definitely not brotli'), 'br');
      res.writeHead(404); return res.end();
    }).listen(p, '127.0.0.1')));
  });
  after(() => site.close());
  const get = (path, extra = {}) => safeFetch(`http://127.0.0.1:${port}${path}`, { allowPrivate: ['127.0.0.1'], ...extra });

  it('decodes a good gzip body in full', async () => {
    const r = await get('/ok');
    assert.equal(r.truncated, false);
    assert.match(r.text, /Plumbing in Austin/);
  });
  it('keeps a bounded prefix, marked truncated, when a small download expands past the limit', async () => {
    const r = await get('/big');
    assert.equal(r.status, 200);
    assert.equal(r.truncated, true, 'the oversized expansion must be reported');
    assert.ok(r.body.length > 0 && r.body.length <= 1_500_000 * 4, `kept ${r.body.length} bytes`);
    assert.match(r.text.slice(0, 200), /<title>Big page<\/title>/);
  });
  it('keeps what decoded, marked truncated, when the stream is cut off', async () => {
    const r = await get('/cut');
    assert.equal(r.truncated, true);
    assert.match(r.text, /<title>Big page<\/title>/);
  });
  it('throws DECODE_FAILED, rather than returning an empty page, when nothing decodes', async () => {
    await refuses(get('/garbage'), 'DECODE_FAILED');
    await refuses(get('/br-garbage'), 'DECODE_FAILED');
  });
  it('does not mistake an empty compressed answer (HEAD) for a failure', async () => {
    const r = await get('/ok', { method: 'HEAD' });
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 0);
    assert.equal(r.truncated, false);
  });
});
