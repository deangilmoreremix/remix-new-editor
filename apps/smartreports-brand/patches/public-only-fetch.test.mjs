// The guard that the build-time patch adds to SmartReports' server (files/public-only-fetch.ts), run here directly (Node strips the types).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PublicOnlyError, assertPublicUrl, createPublicOnlyFetch, installPublicOnlyFetch, isPrivateAddress } from './files/public-only-fetch.ts';

const lookup = async (host) => {
  if (host === 'public.example') return [{ address: '93.184.216.34', family: 4 }];
  if (host === 'other.example') return [{ address: '93.184.216.35', family: 4 }];
  if (host === 'mixed.example') return [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.7', family: 4 }];
  if (host === 'internal.example') return [{ address: '169.254.169.254', family: 4 }];
  if (host === 'v6.example') return [{ address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 }];
  throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' });
};

// A fake network: url -> response. Records every request it is asked to make.
function fakeNet(routes) {
  const calls = [];
  const base = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url || String(input);
    calls.push({ url, redirect: init.redirect, method: init.method, body: init.body, headers: init.headers });
    const r = routes[url];
    if (!r) throw new Error(`no route ${url}`);
    return new Response(r.body ?? null, { status: r.status ?? 200, headers: r.headers || {} });
  };
  return { base, calls };
}
const blocked = (code) => (e) => e instanceof PublicOnlyError && e.code === code;

describe('isPrivateAddress', () => {
  it('refuses loopback, private, link-local, metadata, carrier-grade NAT, multicast and IPv4-mapped forms', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a00:1', 'not-an-ip']) assert.equal(isPrivateAddress(ip), true, ip);
  });
  it('lets ordinary public addresses through', () => {
    for (const ip of ['93.184.216.34', '8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '2606:2800:220:1:248:1893:25c8:1946']) assert.equal(isPrivateAddress(ip), false, ip);
  });
});

describe('assertPublicUrl', () => {
  it('refuses private literals, localhost names, names that resolve (even partly) to private addresses, and unknown names', async () => {
    for (const [url, code] of [['http://127.0.0.1:3001/', 'BLOCKED_ADDRESS'], ['http://[::1]/', 'BLOCKED_ADDRESS'], ['http://169.254.169.254/latest', 'BLOCKED_ADDRESS'], ['http://localhost/', 'BLOCKED_ADDRESS'], ['http://api.localhost/', 'BLOCKED_ADDRESS'],
      ['http://mixed.example/', 'BLOCKED_ADDRESS'], ['http://internal.example/', 'BLOCKED_ADDRESS'], ['http://nowhere.example/', 'DNS_FAILED'], ['ftp://public.example/', 'BAD_URL'], ['file:///etc/passwd', 'BAD_URL']]) {
      await assert.rejects(() => assertPublicUrl(new URL(url), lookup), blocked(code), url);
    }
  });
  it('refuses a public host on a port that is not a web port (mail, SSH, databases), before any lookup, and still calls inward addresses inward', async () => {
    let lookups = 0;
    const counting = async (h) => { lookups += 1; return lookup(h); };
    for (const url of ['http://public.example:25/', 'https://public.example:22/', 'http://public.example:3306/', 'http://93.184.216.34:6379/']) {
      await assert.rejects(() => assertPublicUrl(new URL(url), counting), blocked('BLOCKED_PORT'), url);
    }
    assert.equal(lookups, 0, 'a refused port costs no DNS lookup');
    await assert.rejects(() => assertPublicUrl(new URL('http://127.0.0.1:25/'), counting), blocked('BLOCKED_ADDRESS'));
    for (const url of ['http://public.example/', 'https://public.example/', 'http://public.example:80/', 'https://public.example:443/', 'http://public.example:8080/', 'https://public.example:8443/']) await assertPublicUrl(new URL(url), lookup);
  });
  it('accepts public names and literals', async () => {
    await assertPublicUrl(new URL('https://public.example/a'), lookup);
    await assertPublicUrl(new URL('https://v6.example/'), lookup);
    await assertPublicUrl(new URL('http://93.184.216.34/'), lookup);
  });
});

describe('createPublicOnlyFetch', () => {
  it('passes a public request through untouched and makes no request to a private one', async () => {
    const { base, calls } = fakeNet({ 'https://public.example/': { body: 'hello' } });
    const f = createPublicOnlyFetch(base, { lookup });
    assert.equal(await (await f('https://public.example/')).text(), 'hello');
    await assert.rejects(() => f('http://127.0.0.1:3001/api/settings'), blocked('BLOCKED_ADDRESS'));
    await assert.rejects(() => f(new URL('http://169.254.169.254/latest/meta-data/')), blocked('BLOCKED_ADDRESS'));
    assert.equal(calls.length, 1, 'only the public request was made');
  });

  it('follows redirects itself and checks every hop: a public address that redirects inward is refused before the second request', async () => {
    const { base, calls } = fakeNet({
      'https://public.example/go': { status: 302, headers: { location: 'http://127.0.0.1:3001/api/settings' } },
      'https://public.example/dns': { status: 301, headers: { location: 'http://internal.example/x' } },
      'https://public.example/a': { status: 302, headers: { location: '/b' } },
      'https://public.example/b': { body: 'done' },
    });
    const f = createPublicOnlyFetch(base, { lookup });
    await assert.rejects(() => f('https://public.example/go'), blocked('BLOCKED_ADDRESS'));
    await assert.rejects(() => f('https://public.example/dns'), blocked('BLOCKED_ADDRESS'));
    assert.deepEqual(calls.map((c) => c.url), ['https://public.example/go', 'https://public.example/dns']);
    calls.length = 0;
    assert.equal(await (await f('https://public.example/a')).text(), 'done'); // relative redirects still work
    assert.deepEqual(calls.map((c) => c.url), ['https://public.example/a', 'https://public.example/b']);
    assert.ok(calls.every((c) => c.redirect === 'manual'), 'the real fetch is never left to follow redirects on its own');
  });

  it('leaves the caller\'s credentials behind when a redirect goes to another origin, and keeps them for the same origin', async () => {
    const { base, calls } = fakeNet({
      'https://public.example/a': { status: 302, headers: { location: '/b' } },
      'https://public.example/b': { status: 302, headers: { location: 'https://other.example/c' } },
      'https://other.example/c': { status: 302, headers: { location: 'https://public.example/d' } },
      'https://public.example/d': { body: 'done' },
    });
    const f = createPublicOnlyFetch(base, { lookup });
    const secret = { Authorization: 'Bearer secret', Cookie: 'sid=1', 'Proxy-Authorization': 'Basic x', 'X-Trace': 'keep' };
    assert.equal(await (await f('https://public.example/a', { headers: secret })).text(), 'done');
    const seen = (i) => { const h = new Headers(calls[i].headers); return [h.get('authorization'), h.get('cookie'), h.get('proxy-authorization'), h.get('x-trace')]; };
    assert.deepEqual(seen(0), ['Bearer secret', 'sid=1', 'Basic x', 'keep'], 'the first request carries them');
    assert.deepEqual(seen(1), ['Bearer secret', 'sid=1', 'Basic x', 'keep'], 'a redirect inside the same origin keeps them');
    assert.deepEqual(seen(2), [null, null, null, 'keep'], 'another origin gets no credentials, only the other headers');
    assert.deepEqual(seen(3), [null, null, null, 'keep'], 'coming back to the first origin does not bring them back');
  });
  it('does the same when the headers are given as a Headers object or a list of pairs', async () => {
    for (const headers of [new Headers({ authorization: 'Bearer secret', 'x-trace': 'keep' }), [['authorization', 'Bearer secret'], ['x-trace', 'keep']]]) {
      const { base, calls } = fakeNet({ 'https://public.example/a': { status: 301, headers: { location: 'https://other.example/b' } }, 'https://other.example/b': { body: 'ok' } });
      await createPublicOnlyFetch(base, { lookup })('https://public.example/a', { headers });
      const h = new Headers(calls[1].headers);
      assert.equal(h.get('authorization'), null);
      assert.equal(h.get('x-trace'), 'keep');
    }
  });
  it('stops redirect loops, turns 303 into a GET without a body, and returns a redirect with no Location as it is', async () => {
    const loop = { 'https://public.example/l': { status: 302, headers: { location: '/l' } } };
    await assert.rejects(() => createPublicOnlyFetch(fakeNet(loop).base, { lookup, maxRedirects: 3 })('https://public.example/l'), blocked('TOO_MANY_REDIRECTS'));
    const { base, calls } = fakeNet({ 'https://public.example/post': { status: 303, headers: { location: '/after' } }, 'https://public.example/after': { body: 'ok' }, 'https://public.example/bare': { status: 302 } });
    const f = createPublicOnlyFetch(base, { lookup });
    await f('https://public.example/post', { method: 'POST', body: 'x=1' });
    assert.equal(calls[1].method, 'GET'); assert.equal(calls[1].body, undefined);
    assert.equal((await f('https://public.example/bare')).status, 302);
  });

  it('with redirect "manual" or "error" the first address is still checked, and the request is passed on as given', async () => {
    const { base, calls } = fakeNet({ 'https://public.example/r': { status: 302, headers: { location: 'http://127.0.0.1/' } } });
    const f = createPublicOnlyFetch(base, { lookup });
    const res = await f('https://public.example/r', { redirect: 'manual' });
    assert.equal(res.status, 302); assert.equal(calls[0].redirect, 'manual');
    await assert.rejects(() => f('http://127.0.0.1/', { redirect: 'manual' }), blocked('BLOCKED_ADDRESS'));
  });

  it('accepts a Request object and leaves anything that is not an absolute address to the real fetch', async () => {
    const { base, calls } = fakeNet({ 'https://public.example/q': { body: 'q' } });
    const f = createPublicOnlyFetch(base, { lookup });
    assert.equal(await (await f(new Request('https://public.example/q'))).text(), 'q');
    await assert.rejects(() => f(new Request('http://10.0.0.1/')), blocked('BLOCKED_ADDRESS'));
    await assert.rejects(() => f('/relative'), /no route/); // handed to base, which fails by itself
    assert.equal(calls.length, 2);
  });
});

describe('installPublicOnlyFetch', () => {
  it('wraps the global fetch once', async () => {
    const original = globalThis.fetch;
    try {
      installPublicOnlyFetch();
      const wrapped = globalThis.fetch;
      assert.notEqual(wrapped, original);
      installPublicOnlyFetch();
      assert.equal(globalThis.fetch, wrapped, 'a second install changes nothing');
      await assert.rejects(() => globalThis.fetch('http://127.0.0.1:9/'), blocked('BLOCKED_ADDRESS'));
    } finally { globalThis.fetch = original; delete globalThis[Symbol.for('smartvideo.smartreports.publicOnlyFetch')]; }
  });
});
