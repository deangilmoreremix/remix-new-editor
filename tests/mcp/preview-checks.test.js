// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildChecks, runChecks } from '../../scripts/mcp-preview-checks.mjs';

const KEY_MSG = 'Missing, invalid or revoked SmartVid MCP key.';
const json = (status, body, headers = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });

// A stand-in for a correct deployment: every unauthenticated request is refused the way the real gateway refuses it.
function goodFetch(seen = []) {
  return async (url, init = {}) => {
    const u = new URL(url); seen.push({ path: u.pathname, method: init.method, headers: init.headers || {} });
    if (u.pathname === '/') return json(200, '<!doctype html><html></html>');
    if (u.pathname === '/api/mcp-keys' || u.pathname === '/api/mcp-bridge') return json(401, { error: 'Missing or invalid authorization header' });
    if (u.pathname === '/api/mcp') {
      if (init.method === 'OPTIONS') return new Response(null, { status: 204 });
      if (init.method !== 'POST') return json(405, { jsonrpc: '2.0', error: { code: -32000, message: 'SmartVid MCP accepts POST only.' }, id: null });
      return json(401, { jsonrpc: '2.0', error: { code: -32001, message: KEY_MSG } });
    }
    if (init.method === 'OPTIONS') return json(401, { error: { message: KEY_MSG } });
    return json(401, { error: { message: `${KEY_MSG} Create one in Settings → MCP access` } });
  };
}

describe('mcp-preview-checks', () => {
  it('passes against a deployment that refuses everything unauthenticated', async () => {
    const { ok, results } = await runChecks({ baseUrl: 'https://x.test', fetchImpl: goodFetch() });
    expect(results.filter((r) => !r.pass)).toEqual([]);
    expect(ok).toBe(true);
    expect(results.length).toBe(buildChecks().length);
  });

  it('fails when a spoofed identity header is trusted (200 instead of 401)', async () => {
    const good = goodFetch();
    const bad = async (url, init = {}) => (init.headers?.['x-user-key'] ? json(200, { balance: 1 }) : good(url, init));
    const { ok, results } = await runChecks({ baseUrl: 'https://x.test', fetchImpl: bad });
    expect(ok).toBe(false);
    expect(results.find((r) => !r.pass)?.name).toMatch(/spoofed/);
  });

  it('fails on any 5xx, even where a 5xx would otherwise be listed as acceptable', async () => {
    const down = async () => json(502, { errorMessage: 'import_meta.glob is not a function' });
    const { ok, results } = await runChecks({ baseUrl: 'https://x.test', fetchImpl: down });
    expect(ok).toBe(false);
    expect(results.every((r) => !r.pass)).toBe(true);
  });

  it('fails when the answer is a 401 but not the SmartVid key message (e.g. a generic proxy 401)', async () => {
    const generic = async (url, init = {}) => (new URL(url).pathname.startsWith('/api/mcp-gateway') ? json(401, { error: 'nope' }) : goodFetch()(url, init));
    const { ok } = await runChecks({ baseUrl: 'https://x.test', fetchImpl: generic });
    expect(ok).toBe(false);
  });

  it('flags a CORS policy that allows any origin together with credentials', async () => {
    const wide = async (url, init = {}) => (init.method === 'OPTIONS'
      ? new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-credentials': 'true' } })
      : goodFetch()(url, init));
    const { ok, results } = await runChecks({ baseUrl: 'https://x.test', fetchImpl: wide });
    expect(ok).toBe(false);
    expect(results.filter((r) => !r.pass).every((r) => /CORS/.test(r.name))).toBe(true);
  });

  it('reports an unreachable deployment as a failure, not a crash', async () => {
    const dead = async () => { throw new Error('getaddrinfo ENOTFOUND'); };
    const { ok, results } = await runChecks({ baseUrl: 'https://x.test', fetchImpl: dead });
    expect(ok).toBe(false);
    expect(results[0].actual).toBe('no answer');
  });

  it('never sends a real key: only the made-up one, even with a real-looking key in the environment', async () => {
    const REAL = 'sv_live_REALKEYDONOTSEND0000000000000000000000';
    process.env.SMARTVID_API_KEY = REAL;
    try {
      const seen = [];
      await runChecks({ baseUrl: 'https://x.test', fetchImpl: goodFetch(seen) });
      const sentAuth = seen.map((s) => String(s.headers.authorization || ''));
      expect(sentAuth.some((a) => a.includes(REAL))).toBe(false);
      expect(sentAuth.filter(Boolean).every((a) => /^Bearer (not-a-key|sv_live_a{40})$/.test(a))).toBe(true);
    } finally { delete process.env.SMARTVID_API_KEY; }
  });
});
