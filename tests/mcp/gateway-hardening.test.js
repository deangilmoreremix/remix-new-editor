// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createHandler, publicHost } from '../../netlify/functions/mcp-gateway.js';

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
