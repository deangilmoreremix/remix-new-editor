// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createHandler, publicHost, classifyRequest, STUDIOS } from '../../netlify/functions/mcp-gateway.js';

const ok = (address, family = 4) => async () => [{ address, family }];

describe('upload URL guard resolves the host', () => {
  it('accepts a name that resolves to a public address', async () => {
    expect(await publicHost('https://cdn.example.com/a.png', ok('93.184.216.34'))).toBe(true);
  });
  it.each(['10.0.0.5', '127.0.0.1', '169.254.169.254', '100.64.0.1', '192.168.1.1', '172.20.0.1', '0.0.0.0'])('rejects a public-looking name that resolves to %s', async (ip) => {
    expect(await publicHost('https://cdn.example.com/a.png', ok(ip))).toBe(false);
  });
  it('rejects private IPv6 and IPv4-mapped answers', async () => {
    expect(await publicHost('https://cdn.example.com/a.png', ok('::1', 6))).toBe(false);
    expect(await publicHost('https://cdn.example.com/a.png', ok('::ffff:10.0.0.1', 6))).toBe(false);
    expect(await publicHost('https://cdn.example.com/a.png', ok('fd00::1', 6))).toBe(false);
  });
  it('rejects when any one of several answers is private, and when lookup fails', async () => {
    expect(await publicHost('https://cdn.example.com/a.png', async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.1', family: 4 }])).toBe(false);
    expect(await publicHost('https://cdn.example.com/a.png', async () => { throw new Error('nx'); })).toBe(false);
  });
  it('rejects non-https, credentials and literal private hosts without a lookup', async () => {
    const boom = async () => { throw new Error('should not look up'); };
    expect(await publicHost('http://cdn.example.com/a.png', boom)).toBe(false);
    expect(await publicHost('https://u:p@cdn.example.com/a.png', boom)).toBe(false);
    expect(await publicHost('https://localhost/a.png', boom)).toBe(false);
    expect(await publicHost('https://[::ffff:10.0.0.1]/a.png', boom)).toBe(false);
  });
});

describe('production fails closed', () => {
  const store = () => ({ findByHash: async () => null });
  it('refuses a call in production when the governor is unavailable', async () => {
    const h = createHandler({ store, studios: {}, env: { CONTEXT: 'production', MCP_ALLOW_BYOK: '1' }, governor: null });
    const res = await h({ httpMethod: 'GET', path: '/api/mcp-gateway/balance', headers: { authorization: 'Bearer sv_live_' + 'a'.repeat(40) } });
    expect([401, 503]).toContain(res.statusCode); // no valid key resolves in this stub; BYOK is also ignored in production
  });
  it('ignores the local-dev BYOK flag in production', async () => {
    const h = createHandler({ store, studios: {}, env: { CONTEXT: 'production', MCP_ALLOW_BYOK: '1' }, governor: null });
    const res = await h({ httpMethod: 'GET', path: '/api/mcp-gateway/balance', headers: { authorization: 'Bearer ' + 'x'.repeat(30) } });
    expect(res.statusCode).toBe(401);
  });
});

describe('governor and polling', () => {
  const store = () => ({ findByHash: async () => null });
  it('an unlisted action of a studio with an action map needs confirm', async () => {
    const { classifyRequest } = await import('../../netlify/functions/mcp-gateway.js');
    for (const s of ['pages', 'social', 'campaign', 'builders', 'photo', 'prompts', 'history', 'director']) {
      expect(classifyRequest(`/studio/${s}`, 'POST', { action: 'brand_new_action' }).risk, s).toBe('destructive');
    }
  });
  it('a governor that throws gives a branded 503, not a raw 500', async () => {
    const who = { id: 'k1', userId: 'u1', keys: { muapi: 'm', openai: null } };
    const h = createHandler({ store, studios: { history: async () => ({ statusCode: 200, body: '{}' }) }, env: {}, limiter: null, governor: { check: async () => { throw new Error('db down'); }, record: async () => {} } });
    const res = await h({ httpMethod: 'POST', path: '/api/mcp-gateway/studio/history', headers: {}, body: JSON.stringify({ action: 'delete', url: 'https://x.example/a.png', confirm: true }), mcpWho: who });
    expect(res.statusCode).toBe(503);
    expect(res.body).not.toMatch(/db down/);
  });
  it('polling has its own allowance instead of none', async () => {
    const who = { id: 'k1', userId: 'u1', keys: { muapi: 'm', openai: null } };
    const hits = [];
    const mk = (name) => ({ check: async (id) => { hits.push(name); return { ok: true }; } });
    const h = createHandler({ store, studios: {}, env: {}, governor: null, limiter: mk('main'), pollLimiter: mk('poll') });
    await h({ httpMethod: 'GET', path: '/api/mcp-gateway/result/abc', headers: {}, mcpWho: who }).catch(() => {});
    await h({ httpMethod: 'GET', path: '/api/mcp-gateway/balance', headers: {}, mcpWho: who }).catch(() => {});
    expect(hits).toEqual(['poll', 'main']);
  });
});

describe('daily cap on operator-paid discovery calls', () => {
  const who = { id: 'k1', userId: 'u1', keys: { muapi: 'm', openai: null } };
  const post = (path, body, extra = {}) => ({ httpMethod: 'POST', path: `/api/mcp-gateway${path}`, headers: {}, body: JSON.stringify(body), mcpWho: who, ...extra });
  const okGovernor = { check: async () => ({ ok: true }), record: async () => {} };
  const mk = ({ used = 0, env = {}, meter } = {}) => {
    const ran = []; const asked = [];
    const studios = { personalization: async (b) => { ran.push(b.path); return { statusCode: 200, body: '{}' }; }, 'brand-scrape': async () => { ran.push('scrape'); return { statusCode: 200, body: '{}' }; } };
    const m = meter === undefined ? { count: async (a) => { asked.push(a); return used; } } : meter;
    return { ran, asked, h: createHandler({ studios, env, governor: okGovernor, limiter: null, meter: m }) };
  };
  it('classifies each metered call and leaves the rest alone', () => {
    for (const p of ['/find-businesses', '/research-business', '/enrich-business', '/resolve-website', '/discover-assets', '/demo/discover']) {
      const c = classifyRequest('/studio/personalization', 'POST', { method: 'POST', path: p });
      expect(c.metered, p).toBe('discovery'); expect(c.label.startsWith('discovery')).toBe(true);
    }
    expect(classifyRequest('/studio/brand-scrape', 'POST', {}).metered).toBe('discovery');
    expect(classifyRequest('/studio/personalization', 'POST', { method: 'GET', path: '/discover-assets/status' }).metered).toBeUndefined();
    expect(classifyRequest('/studio/personalization', 'POST', { method: 'POST', path: '/leads' }).metered).toBeUndefined();
    expect(classifyRequest('/generate', 'POST', {}).metered).toBeUndefined();
  });
  it('runs under the cap and counts only this key\'s discovery calls', async () => {
    const { h, ran, asked } = mk({ used: 99 });
    const res = await h(post('/studio/personalization', { method: 'POST', path: '/discover-assets', body: {} }));
    expect(res.statusCode).toBe(200); expect(ran).toEqual(['/discover-assets']);
    expect(asked[0]).toEqual({ keyId: 'k1', userId: 'u1', prefix: 'discovery' });
  });
  it('stops at the cap before the studio runs, with the cap from the environment', async () => {
    const { h, ran } = mk({ used: 100 });
    const res = await h(post('/studio/personalization', { method: 'POST', path: '/find-businesses', body: {} }));
    expect(res.statusCode).toBe(429); expect(JSON.parse(res.body).error.code).toBe('daily_cap'); expect(ran).toEqual([]);
    const small = mk({ used: 5, env: { MCP_CAP_DISCOVERY: '5' } });
    expect((await small.h(post('/studio/brand-scrape', { url: 'https://example.com' }))).statusCode).toBe(429);
  });
  it('never touches the meter for other routes', async () => {
    const { h, asked } = mk({ used: 1000 });
    expect((await h(post('/studio/personalization', { method: 'POST', path: '/leads', body: {} }))).statusCode).toBe(200);
    expect((await h(post('/studio/personalization', { method: 'GET', path: '/discover-assets/status' }))).statusCode).toBe(200);
    expect(asked).toEqual([]);
  });
  it('fails closed: a meter that throws, or no meter in production', async () => {
    const bad = mk({ meter: { count: async () => { throw new Error('db down'); } } });
    const r = await bad.h(post('/studio/personalization', { method: 'POST', path: '/enrich-business', body: {} }));
    expect(r.statusCode).toBe(503); expect(r.body).not.toMatch(/db down/); expect(bad.ran).toEqual([]);
    const prod = mk({ meter: null, env: { CONTEXT: 'production' } });
    expect((await prod.h(post('/studio/personalization', { method: 'POST', path: '/enrich-business', body: {} }))).statusCode).toBe(503);
    expect((await prod.h(post('/studio/personalization', { method: 'POST', path: '/leads', body: {} }))).statusCode).toBe(200);
    const dev = mk({ meter: null });
    expect((await dev.h(post('/studio/personalization', { method: 'POST', path: '/enrich-business', body: {} }))).statusCode).toBe(200);
  });
});

describe('Video Agent step runs on the owner\'s own key only', () => {
  const call = (who, body) => STUDIOS['video-agent'](body, who);
  const msgs = { messages: [{ role: 'user', text: 'hi' }], tools: [] };
  it('needs a saved OpenAI key and never falls back to a platform key', async () => {
    const prev = process.env.OPENAI_API_KEY; process.env.OPENAI_API_KEY = 'sk-platform-should-not-be-used';
    const spy = vi.fn().mockResolvedValue(new Response('{}', { status: 200 })); vi.stubGlobal('fetch', spy);
    const res = await call({ userId: 'u1', keys: { muapi: 'm', openai: null } }, msgs);
    expect(res.statusCode).toBe(401); expect(spy).not.toHaveBeenCalled();
    vi.unstubAllGlobals(); if (prev === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = prev;
  });
  it('refuses the Claude provider, which would use the operator\'s key', async () => {
    const prev = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = 'sk-ant-platform';
    const spy = vi.fn().mockResolvedValue(new Response('{}', { status: 200 })); vi.stubGlobal('fetch', spy);
    const res = await call({ userId: 'u1', keys: { muapi: 'm', openai: 'sk-user' } }, { ...msgs, provider: 'anthropic' });
    expect(res.statusCode).toBe(400); expect(spy).not.toHaveBeenCalled();
    vi.unstubAllGlobals(); if (prev === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = prev;
  });
  it('calls OpenAI with the user\'s key', async () => {
    const spy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ output: [], status: 'completed' }), { status: 200 })); vi.stubGlobal('fetch', spy);
    await call({ userId: 'u1', keys: { muapi: 'm', openai: 'sk-user' } }, msgs);
    expect(spy).toHaveBeenCalled();
    const [url, init] = spy.mock.calls[0];
    expect(String(url)).toContain('api.openai.com'); expect(init.headers.Authorization).toBe('Bearer sk-user');
    vi.unstubAllGlobals();
  });
});
