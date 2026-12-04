import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDirectorProxy } from './directorProxy.mjs';

const BEAM = 'https://abcd1234-10000.app.beam.cloud';
const resolverAt = (url) => { const r = { invalidated: 0, get: async () => url, invalidate: () => { r.invalidated += 1; } }; return r; };

describe('director proxy', () => {
  it('forwards the path and query to the registered address and drops cookies', async () => {
    const seen = [];
    const proxy = createDirectorProxy({
      resolver: resolverAt(BEAM),
      fetchImpl: async (url, init) => { seen.push({ url, init }); return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }); },
    });
    const res = await proxy(new Request('https://smartvid.app/director-api/config/check?x=1', { headers: { cookie: 'session=secret', accept: 'application/json' } }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(seen[0].url, `${BEAM}/config/check?x=1`);
    assert.equal(seen[0].init.headers.get('cookie'), null);
    assert.equal(seen[0].init.headers.get('accept'), 'application/json');
  });

  it('passes a POST body through', async () => {
    let body;
    const proxy = createDirectorProxy({ resolver: resolverAt(BEAM), fetchImpl: async (_u, init) => { body = Buffer.from(init.body).toString(); return new Response('{}'); } });
    await proxy(new Request('https://smartvid.app/director-api/chat', { method: 'POST', body: '{"message":"hi"}', headers: { 'content-type': 'application/json' } }));
    assert.equal(body, '{"message":"hi"}');
  });

  it('answers 503 starting with Retry-After when the backend does not answer, and looks the address up again next time', async () => {
    const resolver = resolverAt(BEAM);
    const proxy = createDirectorProxy({ resolver, fetchImpl: async () => { throw new Error('timeout'); } });
    const res = await proxy(new Request('https://smartvid.app/director-api/config/check'));
    assert.equal(res.status, 503);
    assert.equal(res.headers.get('Retry-After'), '10');
    assert.equal((await res.json()).starting, true);
    assert.equal(resolver.invalidated, 1);
  });

  it('says so when no address is registered', async () => {
    const proxy = createDirectorProxy({ resolver: resolverAt(null), fetchImpl: async () => assert.fail('no fetch') });
    const res = await proxy(new Request('https://smartvid.app/director-api/config/check'));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).starting, false);
  });

  it('hands the browser the socket address', async () => {
    const proxy = createDirectorProxy({ resolver: resolverAt(BEAM), fetchImpl: async () => assert.fail('no fetch') });
    const res = await proxy(new Request('https://smartvid.app/director-api/_endpoint'));
    assert.deepEqual(await res.json(), { url: BEAM });
  });
  it('never replays a POST that timed out: it may still be running on the backend', async () => {
    const resolver = resolverAt(BEAM);
    const timeout = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    const proxy = createDirectorProxy({ resolver, fetchImpl: async () => { throw timeout; } });
    const res = await proxy(new Request('https://smartvid.app/director-api/render/agent/clip', { method: 'POST', body: '{}' }));
    assert.equal(res.status, 504);
    assert.equal((await res.json()).starting, false);
  });

  it('says starting for a POST whose connection was refused, since it never reached the backend', async () => {
    const resolver = resolverAt(BEAM);
    const refused = new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    const proxy = createDirectorProxy({ resolver, fetchImpl: async () => { throw refused; } });
    const res = await proxy(new Request('https://smartvid.app/director-api/render/agent/clip', { method: 'POST', body: '{}' }));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).starting, true);
    assert.equal(resolver.invalidated, 1);
  });

  it("turns Beam's 502 on a read into starting, but passes a POST's 502 through", async () => {
    const proxy = createDirectorProxy({ resolver: resolverAt(BEAM), fetchImpl: async () => new Response('bad gateway', { status: 502 }) });
    const get = await proxy(new Request('https://smartvid.app/director-api/health'));
    assert.equal(get.status, 503);
    assert.equal((await get.json()).starting, true);
    const post = await proxy(new Request('https://smartvid.app/director-api/render/agent/clip', { method: 'POST', body: '{}' }));
    assert.equal(post.status, 502);
  });
});
