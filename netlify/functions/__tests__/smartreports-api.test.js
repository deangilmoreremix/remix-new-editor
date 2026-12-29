import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import handler, { config, createHandler, restOf, sameSiteWrite, smartreportsOrigin } from '../smartreports-api.mjs';
import { createNonceStore, parseSites, verifyRequest } from '../../../apps/smartreports-brand/gateway/serverAuth.mjs';

const SECRET = 'p'.repeat(40);
const env = { SMARTREPORTS_SSO_SECRET: SECRET, SMARTREPORTS_URL: 'https://pod.example.com/ignored' };
const NOW = 1_800_000_000_000;
const buyer = (userId = 'user_1') => async () => ({ ok: true, userId });
const refuse = (status, error) => async () => ({ ok: false, status, body: { error } });
const URL_BASE = 'https://smartvid.app/api/smartreports/v1';

const req = (path, init = {}) => new Request(`${URL_BASE}${path}`, init);
const write = (path, init = {}) => req(path, { method: 'POST', ...init, headers: { 'x-requested-with': 'smartreports', 'content-type': 'application/json', ...(init.headers || {}) } });

/** A pod that records what it was sent and answers like the real one would. */
function pod(answer = () => new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } })) {
  const seen = [];
  const fetchImpl = vi.fn(async (url, init) => {
    seen.push({ url, init });
    return answer(url, init);
  });
  return { seen, fetchImpl };
}

/** What the pod itself would decide about the request this function sent. */
function podVerdict({ url, init }, now = NOW) {
  const u = new URL(url);
  const headers = {};
  for (const [k, v] of Object.entries(init.headers)) headers[k.toLowerCase()] = v;
  return verifyRequest({ secret: SECRET, method: init.method, path: u.pathname + u.search, headers, body: init.body ? Buffer.from(init.body) : Buffer.alloc(0), sites: parseSites('smartvid,go'), nonces: createNonceStore(), now });
}

describe('smartreports-api: who may call it', () => {
  it('turns away someone who is not signed in, and never calls the pod', async () => {
    const p = pod();
    const res = await createHandler({ check: refuse(401, 'SIGN_IN_REQUIRED'), env, fetchImpl: p.fetchImpl })(req('/jobs'));
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(p.fetchImpl).not.toHaveBeenCalled();
  });

  it('turns away a signed-in person who has not bought SmartVideo', async () => {
    const p = pod();
    const res = await createHandler({ check: refuse(403, 'PAID_ACCESS_REQUIRED'), env, fetchImpl: p.fetchImpl })(req('/jobs'));
    expect(res.status).toBe(403);
    expect(p.fetchImpl).not.toHaveBeenCalled();
  });

  it('does not check anything for a path it would refuse anyway', async () => {
    const check = vi.fn(buyer());
    const res = await createHandler({ check, env, fetchImpl: pod().fetchImpl })(new Request('https://smartvid.app/api/smartreports/v1'));
    expect(res.status).toBe(404);
    expect(check).not.toHaveBeenCalled();
  });
});

describe('smartreports-api: writes must come from the studio', () => {
  it('refuses a write without the custom header', async () => {
    const p = pod();
    const res = await createHandler({ check: buyer(), env, fetchImpl: p.fetchImpl })(req('/jobs', { method: 'POST', body: '{}' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('CROSS_SITE');
    expect(p.fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses a write from another website even with the header', async () => {
    const p = pod();
    const res = await createHandler({ check: buyer(), env, fetchImpl: p.fetchImpl })(write('/jobs', { body: '{}', headers: { origin: 'https://evil.example' } }));
    expect(res.status).toBe(403);
    expect(p.fetchImpl).not.toHaveBeenCalled();
  });

  it('accepts a same-site write, with or without an Origin', () => {
    expect(sameSiteWrite(write('/jobs', { body: '{}', headers: { origin: 'https://smartvid.app' } }))).toBe(true);
    expect(sameSiteWrite(write('/jobs', { body: '{}' }))).toBe(true);
    expect(sameSiteWrite(write('/jobs', { body: '{}', headers: { origin: 'null' } }))).toBe(false);
  });

  it('allows reads without the header (a download link works)', async () => {
    const res = await createHandler({ check: buyer(), env, fetchImpl: pod().fetchImpl })(req('/jobs'));
    expect(res.status).toBe(200);
  });

  it('refuses methods it does not use', async () => {
    const res = await createHandler({ check: buyer(), env, fetchImpl: pod().fetchImpl })(req('/jobs', { method: 'OPTIONS' }));
    expect(res.status).toBe(405);
  });
});

describe('smartreports-api: paths', () => {
  it.each([
    ['/api/smartreports/v1', null],
    ['/api/smartreports/v1/', null],
    ['/api/smartreports/v1/jobs', '/jobs'],
    ['/api/smartreports/v1/jobs/abc/reports/audit.docx', '/jobs/abc/reports/audit.docx'],
    ['/api/smartreports/v1/jobs?limit=5', '/jobs?limit=5'],
    ['/api/smartreports/v1/ai-config', '/ai-config'],
    ['/api/smartreports/v1/../x', null],
    ['/api/smartreports/v1/jobs/../../x', null],
    ['/api/smartreports/v1//jobs', null],
    ['/api/smartreports/v1/jobs%2f..%2fx', null],
    ['/api/smartreports/v1/jobs%2e%2e/x', null],
    ['/api/smartreports/v1/jobs/%00', null],
    ['/api/smartreports/v1/jo bs', null],
    ['/api/smartreports/v10/jobs', null],
    ['/api/smartreports/session', null],
  ])('%s -> %s', (url, expected) => {
    expect(restOf(url.includes('://') ? url : `https://smartvid.app${url}`)).toBe(expected);
  });

  it('refuses an over-long query and a query with a line break or backslash', () => {
    expect(restOf(`https://smartvid.app/api/smartreports/v1/jobs?${'a'.repeat(700)}`)).toBeNull();
    expect(restOf('https://smartvid.app/api/smartreports/v1/jobs?x=%0d%0aSet-Cookie')).not.toBeNull(); // percent-escaped text stays text, it is never decoded here
    expect(restOf('https://smartvid.app/api/smartreports/v1/jobs?x=a\\b')).toBeNull();
  });

  it('declares its route in the function, so netlify.toml needs no redirect for it', () => {
    expect(config.path).toBe('/api/smartreports/v1/*');
  });
});

describe('smartreports-api: what the pod receives', () => {
  it('signs the verified person, the method, the exact path and the exact body', async () => {
    const p = pod();
    const body = JSON.stringify({ url: 'https://example.com' });
    const res = await createHandler({ check: buyer('user_77'), env, now: () => NOW, fetchImpl: p.fetchImpl })(write('/jobs?x=1', { body }));
    expect(res.status).toBe(200);
    expect(p.seen).toHaveLength(1);
    const { url, init } = p.seen[0];
    expect(url).toBe('https://pod.example.com/_api/v1/jobs?x=1');
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('manual');
    const verdict = podVerdict(p.seen[0]);
    expect(verdict).toMatchObject({ ok: true, user: 'user_77', site: 'smartvid', openaiKey: '' });
  });

  it('cannot be made to act as someone else by anything the browser sends', async () => {
    const p = pod();
    await createHandler({ check: buyer('user_1'), env, now: () => NOW, fetchImpl: p.fetchImpl })(
      req('/jobs', { headers: { 'x-sr-user': 'user_2', 'x-sr-site': 'go', 'x-sr-sig': 'a'.repeat(64), 'x-forwarded-user': 'user_2', cookie: 'sr=abc; __session=zzz', authorization: 'Bearer secret-token' } }),
    );
    const sent = Object.fromEntries(Object.entries(p.seen[0].init.headers).map(([k, v]) => [k.toLowerCase(), v]));
    expect(sent['x-sr-user']).toBe('user_1');
    expect(sent['x-sr-site']).toBe('smartvid');
    expect(sent.cookie).toBeUndefined();
    expect(sent.authorization).toBeUndefined();
    expect(sent['x-forwarded-user']).toBeUndefined();
    expect(podVerdict(p.seen[0])).toMatchObject({ ok: true, user: 'user_1' });
  });

  it('passes the persons own OpenAI key only as a signed header, and never in the URL or body', async () => {
    const p = pod();
    const key = 'sk-test-' + 'k'.repeat(40);
    const res = await createHandler({ check: buyer(), env, now: () => NOW, fetchImpl: p.fetchImpl })(write('/jobs', { body: '{}', headers: { 'x-openai-key': key } }));
    expect(res.status).toBe(200);
    const { url, init } = p.seen[0];
    expect(podVerdict(p.seen[0])).toMatchObject({ ok: true, openaiKey: key });
    expect(url).not.toContain(key);
    expect(String(init.body)).not.toContain(key);
    expect(JSON.stringify(await res.clone().text())).not.toContain(key);
    // The key is not in anything the function logs.
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await createHandler({ check: buyer(), env: { ...env, SMARTREPORTS_URL: '' }, fetchImpl: p.fetchImpl })(write('/jobs', { body: '{}', headers: { 'x-openai-key': key } }));
    expect(JSON.stringify(log.mock.calls)).not.toContain(key);
    log.mockRestore();
  });

  it('sends no key header at all when the person has none (no platform key, no fallback)', async () => {
    const p = pod();
    await createHandler({ check: buyer(), env, now: () => NOW, fetchImpl: p.fetchImpl })(req('/jobs'));
    const sent = Object.fromEntries(Object.entries(p.seen[0].init.headers).map(([k, v]) => [k.toLowerCase(), v]));
    expect(sent['x-sr-openai-key']).toBeUndefined();
    expect(sent['x-sr-key-sha256']).toBe('-');
  });

  it('refuses a body over 5 MB before the pod hears of it', async () => {
    const p = pod();
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    const res = await createHandler({ check: buyer(), env, fetchImpl: p.fetchImpl })(write('/agency/logo', { method: 'PUT', body: big, headers: { 'content-type': 'application/octet-stream' } }));
    expect(res.status).toBe(413);
    expect(p.fetchImpl).not.toHaveBeenCalled();
  });

  it('sends the binary body of a logo upload through untouched', async () => {
    const p = pod();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3, 255]);
    await createHandler({ check: buyer(), env, now: () => NOW, fetchImpl: p.fetchImpl })(write('/agency/logo', { method: 'PUT', body: png, headers: { 'content-type': 'application/octet-stream' } }));
    expect(Buffer.from(p.seen[0].init.body).equals(png)).toBe(true);
    expect(podVerdict(p.seen[0]).ok).toBe(true);
  });
});

describe('smartreports-api: what the browser receives', () => {
  it('passes a download through with its name and type, never a cookie, always no-store', async () => {
    const p = pod(() => new Response('PK-binary', { status: 200, headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'content-disposition': 'attachment; filename="audit.docx"', 'content-length': '9', 'set-cookie': 'pod=1; Path=/', 'cache-control': 'public, max-age=999', 'x-powered-by': 'next', 'access-control-allow-origin': '*' } }));
    const res = await createHandler({ check: buyer(), env, now: () => NOW, fetchImpl: p.fetchImpl })(req('/jobs/abc/reports/audit.docx'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="audit.docx"');
    expect(res.headers.get('content-type')).toContain('wordprocessingml');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await res.text()).toBe('PK-binary');
  });

  it('passes the pods own refusals (a cross-person 404, a rate limit) through so the page can show them', async () => {
    const p = pod(() => new Response('{"error":"NOT_FOUND","message":"No such finished audit."}', { status: 404, headers: { 'content-type': 'application/json' } }));
    const res = await createHandler({ check: buyer(), env, now: () => NOW, fetchImpl: p.fetchImpl })(req('/jobs/not-mine'));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('NOT_FOUND');
  });

  it('answers a clear 502 when the pod is down, asleep or broken, and never shows its error page', async () => {
    const down = vi.fn(async () => { throw new TypeError('fetch failed'); });
    const r1 = await createHandler({ check: buyer(), env, fetchImpl: down })(write('/jobs', { body: '{}' }));
    expect(r1.status).toBe(502);
    expect((await r1.json()).error).toBe('SERVICE_UNAVAILABLE');
    expect(down).toHaveBeenCalledTimes(1); // a write is never repeated

    const html = pod(() => new Response('<html>Bad gateway at beam</html>', { status: 502, headers: { 'content-type': 'text/html' } }));
    const r2 = await createHandler({ check: buyer(), env, fetchImpl: html.fetchImpl })(req('/jobs'));
    expect(r2.status).toBe(502);
    expect(await r2.text()).not.toContain('beam');
  });

  it('tries a read once more when the first connection to a sleeping pod drops', async () => {
    let calls = 0;
    const flaky = vi.fn(async () => { calls += 1; if (calls === 1) throw new TypeError('fetch failed'); return new Response('{"jobs":[]}', { status: 200, headers: { 'content-type': 'application/json' } }); });
    const res = await createHandler({ check: buyer(), env, fetchImpl: flaky })(req('/jobs'));
    expect(res.status).toBe(200);
    expect(flaky).toHaveBeenCalledTimes(2);
  });

  it('never follows a redirect from the pod', async () => {
    const p = pod(() => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }));
    const res = await createHandler({ check: buyer(), env, fetchImpl: p.fetchImpl })(req('/jobs'));
    expect(res.status).toBe(502);
    expect(res.headers.get('location')).toBeNull();
  });
});

describe('smartreports-api: configuration', () => {
  it.each([
    ['no secret', { SMARTREPORTS_URL: 'https://pod.example.com' }],
    ['a short secret', { SMARTREPORTS_SSO_SECRET: 'short', SMARTREPORTS_URL: 'https://pod.example.com' }],
    ['no address', { SMARTREPORTS_SSO_SECRET: SECRET }],
    ['an http address', { SMARTREPORTS_SSO_SECRET: SECRET, SMARTREPORTS_URL: 'http://pod.example.com' }],
    ['an address with a password', { SMARTREPORTS_SSO_SECRET: SECRET, SMARTREPORTS_URL: 'https://user:pass@pod.example.com' }],
  ])('says it is not set up with %s (and logs no secret)', async (_n, e) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = pod();
    const res = await createHandler({ check: buyer(), env: e, fetchImpl: p.fetchImpl })(req('/jobs'));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('NOT_CONFIGURED');
    expect(p.fetchImpl).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET);
    log.mockRestore();
  });

  it('only accepts local http outside production', () => {
    expect(smartreportsOrigin({ SMARTREPORTS_URL: 'http://localhost:3000' })).toBe('http://localhost:3000');
    expect(smartreportsOrigin({ SMARTREPORTS_URL: 'http://localhost:3000', CONTEXT: 'production' })).toBeNull();
    expect(smartreportsOrigin({ SMARTREPORTS_URL: 'https://pod.example.com/x' })).toBe('https://pod.example.com');
  });

  it('exports a default handler that fails closed with no Clerk setup', async () => {
    const res = await handler(req('/jobs'));
    expect([401, 403, 503]).toContain(res.status);
  });
});

describe('smartreports-api: the signer is the pods own file', () => {
  it('_shared/srServerAuth.mjs is byte-identical to apps/smartreports-brand/gateway/serverAuth.mjs', () => {
    const a = readFileSync(resolve(__dirname, '../_shared/srServerAuth.mjs'));
    const b = readFileSync(resolve(__dirname, '../../../apps/smartreports-brand/gateway/serverAuth.mjs'));
    expect(a.equals(b)).toBe(true);
  });
});

describe('smartreports-api: the shared forwarding file is the same in both places', () => {
  it('_shared/srBff.mjs is byte-identical to apps/smartreports-brand/bff/bff.mjs', () => {
    const a = readFileSync(resolve(__dirname, '../_shared/srBff.mjs'));
    const b = readFileSync(resolve(__dirname, '../../../apps/smartreports-brand/bff/bff.mjs'));
    expect(a.equals(b)).toBe(true);
  });
});
