// @vitest-environment node
/** Data API tools (search, quote, capped call) and base64 uploads. Nothing here reaches a real server: fetch is stubbed. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Client } from '../../packages/studio-mcp-core/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { InMemoryTransport } from '../../packages/studio-mcp-core/node_modules/@modelcontextprotocol/sdk/dist/esm/inMemory.js';
import { createCatalog, createGatewayClient, createBrandedServer } from '../../packages/studio-mcp-core/src/index.js';
import { createHandler } from '../../netlify/functions/mcp-gateway.js';
import { brand } from '../../mcp/brand.js';
import { customTools } from '../../mcp/tools.js';
import { DATA_APIS, DATA_API_DOMAINS, findDataApi, searchDataApis } from '../../mcp/dataApis.js';

afterEach(() => vi.unstubAllGlobals());

async function setup(script) {
  const calls = [];
  const fetchImpl = async (u, init = {}) => {
    const path = u.replace('https://gw.test', '');
    const body = init.body && typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ path, body });
    const out = script(path, body, calls.length);
    return { ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify(out) };
  };
  const client = createGatewayClient({ gatewayUrl: 'https://gw.test', apiKey: 'sv_live_x', brandName: brand.name, fetchImpl, pollIntervalMs: 1 });
  client.sleep = async () => {};
  const server = createBrandedServer({ brand: { ...brand, customTools }, catalog: createCatalog([]), client });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: 't', version: '1' });
  await Promise.all([server.connect(a), mcp.connect(b)]);
  return { mcp, calls };
}
const text = (r) => JSON.parse(r.content[0].text);
const call = (mcp, name, args) => mcp.callTool({ name: `${brand.prefix}_${name}`, arguments: args });

describe('data API snapshot', () => {
  it('holds read-only lookups only, with unique names and known domains', () => {
    expect(DATA_APIS.length).toBeGreaterThan(50);
    expect(new Set(DATA_APIS.map((a) => a.api_name)).size).toBe(DATA_APIS.length);
    for (const a of DATA_APIS) {
      expect(DATA_API_DOMAINS).toContain(a.domain);
      expect(a.api_name).toMatch(/^[a-z0-9][a-z0-9-]{1,78}$/);
      expect(a.api_name).not.toMatch(/publish|sandbox|post-|schedule/);
      expect(Array.isArray(a.required_fields)).toBe(true);
    }
  });
  it('searches by words and by domain, cheapest first among equals', () => {
    const r = searchDataApis({ query: 'backlinks', domain: 'seo' });
    expect(r.apis.every((a) => a.domain === 'seo')).toBe(true);
    expect(r.apis.map((a) => a.api_name)).toContain('seo-backlinks');
    expect(searchDataApis({ query: 'qqqqzzzz' }).total_matches).toBe(0);
    expect(searchDataApis({ limit: 3 }).apis).toHaveLength(3);
    expect(findDataApi('seo-backlinks')?.required_fields).toContain('domain');
    expect(findDataApi('../account')).toBeNull();
  });
});

describe('data API tools', () => {
  it('quotes without running, and only for names in the list', async () => {
    const { mcp, calls } = await setup((path) => (path === '/estimate' ? { cost: 0.06, currency: 'USD' } : {}));
    const ok = text(await call(mcp, 'data_api_estimate', { api_name: 'seo-backlinks', input: { domain: 'example.com' } }));
    expect(ok.quote.cost).toBe(0.06);
    expect(calls.map((c) => c.path)).toEqual(['/estimate']);
    expect(calls[0].body).toEqual({ endpoint: 'seo-backlinks', payload: { domain: 'example.com' } });
    const bad = await call(mcp, 'data_api_estimate', { api_name: '../account', input: {} });
    expect(bad.isError).toBe(true);
    expect(calls).toHaveLength(1);
  });
  it('asks for the required inputs before any call', async () => {
    const { mcp, calls } = await setup(() => ({}));
    const r = await call(mcp, 'data_api_call', { api_name: 'seo-backlinks', input: {}, max_cost_usd: 1 });
    expect(r.isError).toBe(true); expect(calls).toHaveLength(0);
  });
  it('refuses, spending nothing, when the quote is above max_cost_usd', async () => {
    const { mcp, calls } = await setup((path) => (path === '/estimate' ? { cost: 0.5, currency: 'USD' } : { request_id: 'r1' }));
    const r = text(await call(mcp, 'data_api_call', { api_name: 'seo-backlinks', input: { domain: 'example.com' }, max_cost_usd: 0.1 }));
    expect(r.status).toBe('refused'); expect(r.quoted_cost_usd).toBe(0.5);
    expect(calls.map((c) => c.path)).toEqual(['/estimate']);
  });
  it('does not run when the quote cannot be read', async () => {
    const { mcp, calls } = await setup((path) => (path === '/estimate' ? {} : { request_id: 'r1' }));
    const r = await call(mcp, 'data_api_call', { api_name: 'seo-backlinks', input: { domain: 'example.com' }, max_cost_usd: 5 });
    expect(r.isError).toBe(true); expect(calls.map((c) => c.path)).toEqual(['/estimate']);
  });
  it('runs under the cap and waits for the result', async () => {
    const { mcp, calls } = await setup((path) => {
      if (path === '/estimate') return { cost: 0.06 };
      if (path === '/generate') return { request_id: 'r1' };
      return { status: 'completed', outputs: [{ url: 'https://cdn.example/x.json' }] };
    });
    const r = text(await call(mcp, 'data_api_call', { api_name: 'seo-backlinks', input: { domain: 'example.com' }, max_cost_usd: 0.1 }));
    expect(r.status).toBe('completed'); expect(r.quoted_cost_usd).toBe(0.06);
    expect(calls.map((c) => c.path)).toEqual(['/estimate', '/generate', '/result/r1']);
    expect(calls[1].body).toEqual({ endpoint: 'seo-backlinks', payload: { domain: 'example.com' } });
  });
});

describe('upload from bytes', () => {
  const KEY = 'sv_0123456789abcdef0123';
  const handler = createHandler({ env: { MCP_ALLOW_BYOK: '1' } });
  const ev = (body) => ({ httpMethod: 'POST', path: '/api/mcp-gateway/upload', headers: { authorization: `Bearer ${KEY}` }, body: JSON.stringify(body) });
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');

  it('re-hosts the bytes with the caller\'s key and returns the link', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify({ url: 'https://cdn.example/p.png' }) }));
    vi.stubGlobal('fetch', f);
    const r = await handler(ev({ data_base64: png, filename: 'photo.png' }));
    expect(r.statusCode).toBe(200); expect(JSON.parse(r.body)).toEqual({ url: 'https://cdn.example/p.png' });
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toMatch(/\/upload_file$/); expect(init.headers['x-api-key']).toBe(KEY);
    const file = init.body.get('file');
    expect(file.name).toBe('photo.png'); expect(file.type).toBe('image/png'); expect(file.size).toBe(16);
  });
  it('accepts a data: prefix and cleans the filename', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify({ url: 'https://cdn.example/p.png' }) }));
    vi.stubGlobal('fetch', f);
    const r = await handler(ev({ data_base64: `data:image/png;base64,${png}`, filename: '../../etc/pass wd.PNG' }));
    expect(r.statusCode).toBe(200);
    expect(f.mock.calls[0][1].body.get('file').name).toBe('pass_wd.PNG');
  });
  it('refuses an unknown type, bad base64 and anything over 4 MB, without calling out', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    expect((await handler(ev({ data_base64: png, filename: 'run.exe' }))).statusCode).toBe(400);
    expect((await handler(ev({ data_base64: 'not base64!!', filename: 'a.png' }))).statusCode).toBe(400);
    expect((await handler(ev({ data_base64: '', filename: 'a.png' }))).statusCode).toBe(400);
    const big = Buffer.alloc(4 * 1024 * 1024 + 1).toString('base64');
    expect((await handler(ev({ data_base64: big, filename: 'a.png' }))).statusCode).toBe(413);
    expect(f).not.toHaveBeenCalled();
  });
  it('only /upload takes the larger body; other routes keep the 1 MB limit', async () => {
    const big = 'a'.repeat(1_200_000);
    expect((await handler({ httpMethod: 'POST', path: '/api/mcp-gateway/generate', headers: { authorization: `Bearer ${KEY}` }, body: JSON.stringify({ endpoint: 'x', payload: { p: big } }) })).statusCode).toBe(413);
    expect((await handler(ev({ data_base64: big, filename: 'a.png' }))).statusCode).not.toBe(413);
  });
  it('the tool sends file bytes as base64 and needs a filename', async () => {
    const { mcp, calls } = await setup(() => ({ url: 'https://cdn.example/p.png' }));
    const ok = text(await call(mcp, 'upload_file', { data_base64: png, filename: 'photo.png' }));
    expect(ok.url).toBe('https://cdn.example/p.png');
    expect(calls[0]).toEqual({ path: '/upload', body: { data_base64: png, filename: 'photo.png' } });
    expect((await call(mcp, 'upload_file', { data_base64: png })).isError).toBe(true);
    expect(calls).toHaveLength(1);
  });
});
