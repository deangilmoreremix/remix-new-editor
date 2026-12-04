import { describe, it, expect } from 'vitest';
import { directorFetch, resolveDirectorSocketUrl } from '../directorClient.js';

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

describe('directorFetch', () => {
  it('wakes the backend with GET /health, then sends a POST exactly once', async () => {
    const calls = [];
    const seq = [json(503, { starting: true }, { 'Retry-After': '0' }), json(200, { ok: true }), json(200, { done: true })];
    const waking = [];
    const res = await directorFetch('/render/agent/clip', { method: 'POST', body: '{}' }, {
      fetchImpl: async (url, init) => { calls.push(`${init.method} ${url}`); return seq.shift(); },
      onWaking: (on) => waking.push(on),
    });
    expect(await res.json()).toEqual({ done: true });
    expect(calls).toEqual(['GET /director-api/health', 'GET /director-api/health', 'POST /director-api/render/agent/clip']);
    expect(waking).toEqual([true, false]);
  });

  it('does not resend a POST the proxy says may still be running', async () => {
    let posts = 0;
    const res = await directorFetch('/render/agent/clip', { method: 'POST', body: '{}' }, {
      fetchImpl: async (_url, init) => {
        if (init.method === 'GET') return json(200, { ok: true });
        posts += 1;
        return json(504, { starting: false });
      },
    });
    expect(res.status).toBe(504);
    expect(posts).toBe(1);
  });
});

describe('resolveDirectorSocketUrl', () => {
  it("uses Vite's dev proxy in development, without asking for /_endpoint", async () => {
    const url = await resolveDirectorSocketUrl({ dev: true, fetchImpl: async () => { throw new Error('should not fetch'); } });
    expect(url).toBe('/director-api');
  });

  it('asks the proxy for the backend address in production', async () => {
    const url = await resolveDirectorSocketUrl({ dev: false, fetchImpl: async () => json(200, { url: 'https://x-10000.app.beam.cloud' }) });
    expect(url).toBe('https://x-10000.app.beam.cloud');
  });
});

describe('directorFetch: only buyers can use Director', () => {
  it("sends the viewer's Clerk session token", async () => {
    const seen = [];
    await directorFetch('/render/agent/subtitle', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } }, {
      authHeaders: async () => ({ Authorization: 'Bearer clerk-token' }),
      paidNow: () => true,
      onUpgrade: () => { throw new Error('a buyer must not see the upgrade screen'); },
      fetchImpl: async (url, init) => { seen.push({ url, auth: new Headers(init.headers).get('authorization') }); return json(200, { ok: true }); },
    });
    // The warm-up is authenticated too: the proxy answers a tokenless /health itself, so only a buyer's warm-up wakes Beam.
    expect(seen).toEqual([
      { url: '/director-api/health', auth: 'Bearer clerk-token' },
      { url: '/director-api/render/agent/subtitle', auth: 'Bearer clerk-token' },
    ]);
  });

  it('opens the upgrade screen when the proxy says sign in or buy first', async () => {
    let upgrades = 0;
    const res = await directorFetch('/render/agent/subtitle', { method: 'POST', body: '{}' }, {
      authHeaders: async () => ({}),
      paidNow: () => null, // Clerk not loaded yet: the server decides
      onUpgrade: () => { upgrades += 1; },
      fetchImpl: async (_url, init) => (init.method === 'GET' ? json(200, { ok: true }) : json(401, { error: 'SIGN_IN_REQUIRED', upgrade: true })),
    });
    expect(res.status).toBe(401);
    expect(upgrades).toBe(1);
  });

  it('a known non-buyer gets the upgrade screen without waking the backend', async () => {
    let upgrades = 0;
    const res = await directorFetch('/videodb/collection/default/video', { method: 'POST', body: '{}' }, {
      paidNow: () => false,
      onUpgrade: () => { upgrades += 1; },
      fetchImpl: async () => { throw new Error('should not fetch'); },
    });
    expect([401, 403]).toContain(res.status);
    expect((await res.json()).upgrade).toBe(true);
    expect(upgrades).toBe(1);
  });

  it('a read is never blocked in the browser: the proxy decides (and answers a visitor without waking Beam)', async () => {
    const res = await directorFetch('/config/check', { method: 'GET' }, {
      paidNow: () => false,
      onUpgrade: () => { throw new Error('no upgrade screen for a read'); },
      fetchImpl: async () => json(200, { ok: true }),
    });
    expect(res.status).toBe(200);
  });
});

describe('directorFetch: a fresh Clerk token for every send', () => {
  it('fetches the token after the warm-up and again on each retry, so a cold start never sends an expired one', async () => {
    const log = [];
    let n = 0;
    const seq = [
      json(503, { starting: true }, { 'Retry-After': '0' }), // warm-up: still starting
      json(200, { ok: true }), // warm-up: up
      json(503, { starting: true }, { 'Retry-After': '0' }), // the POST never reached the backend
      json(200, { done: true }),
    ];
    const res = await directorFetch('/render/agent/subtitle', { method: 'POST', body: '{}' }, {
      paidNow: () => true,
      onUpgrade: () => { throw new Error('a buyer must not see the upgrade screen'); },
      authHeaders: async () => { n += 1; log.push(`token ${n}`); return { Authorization: `Bearer t${n}` }; },
      fetchImpl: async (url, init) => { log.push(`${init.method} ${url} ${new Headers(init.headers).get('authorization')}`); return seq.shift(); },
    });
    expect(await res.json()).toEqual({ done: true });
    expect(log).toEqual([
      'token 1',
      'GET /director-api/health Bearer t1',
      'token 2',
      'GET /director-api/health Bearer t2',
      'token 3',
      'POST /director-api/render/agent/subtitle Bearer t3',
      'token 4',
      'POST /director-api/render/agent/subtitle Bearer t4',
    ]);
  });
});
