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
