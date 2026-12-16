import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createEndpointResolver, isBeamUrl } from './serviceEndpoint.js';

const A = 'https://aaaa1111-2222-3333-4444-555566667777-8000.app.beam.cloud';
const B = 'https://bbbb1111-2222-3333-4444-555566667777-8000.app.beam.cloud';
const base = { name: 'opengrab-worker', supabaseUrl: 'https://x.supabase.co', anonKey: 'anon' };
const rows = (url) => async () => ({ ok: true, json: async () => (url ? [{ url }] : []) });
const clock = () => { let t = 1000; return { now: () => t, tick: (ms) => { t += ms; } }; };

describe('isBeamUrl', () => {
  it('accepts only https *.app.beam.cloud hosts', () => {
    assert.equal(isBeamUrl(A), true);
    for (const bad of ['http://a.app.beam.cloud', 'https://evil.com', 'https://a.app.beam.cloud.evil.com', 'https://a.app.beam.cloud/x', 'https://user@a.app.beam.cloud', '', null, undefined]) {
      assert.equal(isBeamUrl(bad), false, String(bad));
    }
  });
});

describe('createEndpointResolver', () => {
  it('an address set in the environment wins and nothing is looked up', async () => {
    let calls = 0;
    const r = createEndpointResolver({ ...base, pinned: 'http://127.0.0.1:8000/', fetchImpl: async () => { calls += 1; } });
    assert.equal(await r.get(), 'http://127.0.0.1:8000');
    assert.equal(calls, 0);
  });

  it('reads the registry with the anon key and the right filter, and caches the answer', async () => {
    const seen = [];
    const c = clock();
    const r = createEndpointResolver({ ...base, now: c.now, fetchImpl: async (url, init) => { seen.push({ url, init }); return rows(A)(); } });
    assert.equal(await r.get(), A);
    assert.equal(await r.get(), A);
    assert.equal(seen.length, 1);
    assert.match(seen[0].url, /\/rest\/v1\/service_endpoints\?select=url&name=eq\.opengrab-worker&limit=1$/);
    assert.equal(seen[0].init.headers.apikey, 'anon');
    c.tick(31_000);
    await r.get();
    assert.equal(seen.length, 2);
  });

  it('follows a redeploy after the cache expires or is invalidated', async () => {
    let current = A;
    const c = clock();
    const r = createEndpointResolver({ ...base, now: c.now, fetchImpl: async () => rows(current)() });
    assert.equal(await r.get(), A);
    current = B;
    assert.equal(await r.get(), A); // still cached
    r.invalidate();
    assert.equal(await r.get(), B);
  });

  it('ignores a registry row that is not a Beam address', async () => {
    const r = createEndpointResolver({ ...base, fetchImpl: rows('https://evil.example.com') });
    assert.equal(await r.get(), null);
  });

  it('is null when there is nothing to look up, or the registry has no row', async () => {
    assert.equal(await createEndpointResolver({ name: 'x', fetchImpl: rows(A) }).get(), null);
    assert.equal(await createEndpointResolver({ ...base, fetchImpl: rows(null) }).get(), null);
  });

  it('keeps serving the last good address when a refresh fails', async () => {
    let fail = false;
    const c = clock();
    const r = createEndpointResolver({ ...base, now: c.now, fetchImpl: async () => { if (fail) throw new Error('down'); return rows(A)(); } });
    assert.equal(await r.get(), A);
    fail = true;
    c.tick(60_000);
    assert.equal(await r.get(), A);
    r.invalidate();
    assert.equal(await r.get(), A);
  });

  it('returns null, not an error, when the first lookup fails', async () => {
    const r = createEndpointResolver({ ...base, fetchImpl: async () => { throw new Error('down'); } });
    assert.equal(await r.get(), null);
  });
});
