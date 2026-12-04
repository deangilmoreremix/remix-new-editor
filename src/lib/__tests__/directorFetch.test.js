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
