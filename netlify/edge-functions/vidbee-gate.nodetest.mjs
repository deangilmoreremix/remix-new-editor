import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { handleSession, handleProxy, issueSession, readSession, userKey, isAllowed } from './vidbee-gate.js';

const vars = { VIDBEE_SESSION_SECRET: 's3cret', VIDBEE_GATE_TOKEN: 'gate-token', VIDBEE_PER_USER: '1', SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'anon' };
const envOf = (o = {}) => (k) => ({ ...vars, ...o })[k] || '';
const supabase = (user) => async (url, init) => {
  assert.match(String(url), /\/auth\/v1\/user$/);
  assert.equal(init.headers.apikey, 'anon');
  return init.headers.authorization === 'Bearer good' ? new Response(JSON.stringify(user), { status: 200 }) : new Response('{}', { status: 401 });
};

describe('session cookie', () => {
  it('round-trips, expires and rejects tampering', async () => {
    const env = envOf();
    const c = await issueSession('user-1', env, 1000);
    assert.equal(await readSession(c, env, 2000), 'user-1');
    assert.equal(await readSession(c, env, 1000 + 9 * 3600 * 1000), null);
    assert.equal(await readSession(`${c.slice(0, -1)}${c.endsWith('0') ? '1' : '0'}`, env, 2000), null);
    assert.equal(await readSession(c, envOf({ VIDBEE_SESSION_SECRET: 'other' }), 2000), null);
    assert.equal(await readSession('', env), null);
  });
  it('derives a stable 32-hex user key from the gate token', async () => {
    const a = await userKey('u1', envOf());
    assert.match(a, /^[0-9a-f]{32}$/);
    assert.equal(a, await userKey('u1', envOf()));
    assert.notEqual(a, await userKey('u2', envOf()));
  });
});

describe('access rules', () => {
  it('needs VIDBEE_PER_USER=1 or an allowlist; never anonymous', () => {
    assert.equal(isAllowed({ id: 'u' }, envOf()), true);
    assert.equal(isAllowed(undefined, envOf()), false);
    assert.equal(isAllowed({ id: 'u' }, envOf({ VIDBEE_PER_USER: '' })), false);
    assert.equal(isAllowed({ id: 'u', email: 'A@x.com' }, envOf({ VIDBEE_ALLOWED_USERS: 'a@x.com', VIDBEE_PER_USER: '' })), true);
    assert.equal(isAllowed({ id: 'u2' }, envOf({ VIDBEE_ALLOWED_USERS: 'a@x.com' })), false);
  });
});

describe('POST /api/vidbee/session', () => {
  const post = (auth) => new Request('https://smartvid.app/api/vidbee/session', { method: 'POST', headers: auth ? { authorization: auth } : {} });
  it('401 without a valid sign-in, 200 + cookie with one', async () => {
    const f = supabase({ id: 'u1', email: 'a@x.com' });
    assert.equal((await handleSession(post(), envOf(), f)).status, 401);
    assert.equal((await handleSession(post('Bearer bad'), envOf(), f)).status, 401);
    const ok = await handleSession(post('Bearer good'), envOf(), f);
    assert.equal(ok.status, 200);
    const cookie = ok.headers.get('set-cookie');
    assert.match(cookie, /^vidbee_session=.+; Path=\/vidbee; HttpOnly;.*SameSite=Lax; Secure/);
    assert.equal(await readSession(cookie.split(';')[0].split('=')[1], envOf()), 'u1');
  });
  it('403 when not allowed, 503 when unconfigured, 405 for GET', async () => {
    const f = supabase({ id: 'u1' });
    assert.equal((await handleSession(post('Bearer good'), envOf({ VIDBEE_PER_USER: '' }), f)).status, 403);
    assert.equal((await handleSession(post('Bearer good'), envOf({ VIDBEE_SESSION_SECRET: '' }), f)).status, 503);
    assert.equal((await handleSession(new Request('https://smartvid.app/api/vidbee/session'), envOf(), f)).status, 405);
  });
});

describe('/vidbee proxy', () => {
  it('401 without a cookie (reconnect header for API calls, page for the iframe)', async () => {
    const api = await handleProxy(new Request('https://smartvid.app/vidbee/rpc/x', { method: 'POST' }), envOf());
    assert.equal(api.status, 401);
    assert.equal(api.headers.get('X-SmartVid-Reconnect'), '1');
    const page = await handleProxy(new Request('https://smartvid.app/vidbee/?parent=https%3A%2F%2Fsmartvid.app', { headers: { 'sec-fetch-dest': 'iframe' } }), envOf());
    assert.match(await page.text(), /Reconnect/);
  });
  it('forwards with the gate secret and a per-user header, drops cookies and spoofed headers, blocks cross-site writes', async () => {
    const seen = [];
    const srv = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { seen.push({ url: q.url, h: q.headers, b }); r.setHeader('content-type', 'text/plain'); r.end('hi'); }); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const env = envOf({ VIDBEE_WEB_URL: `http://127.0.0.1:${srv.address().port}` });
    const cookie = `vidbee_session=${await issueSession('u1', env)}`;
    const res = await handleProxy(new Request('https://smartvid.app/vidbee/rpc/a?x=1', { method: 'POST', body: '{"k":1}', headers: { cookie, authorization: 'Bearer t', 'x-smartvid-user': 'a'.repeat(32), 'x-smartvid-gate': 'attacker', 'sec-fetch-site': 'same-origin' }, duplex: 'half' }), env);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'hi');
    const s = seen[0];
    assert.equal(s.url, '/vidbee/rpc/a?x=1');
    assert.equal(s.b, '{"k":1}');
    assert.equal(s.h['x-smartvid-gate'], 'gate-token');
    assert.equal(s.h['x-vidbee-gate'], 'gate-token');
    assert.equal(s.h['x-smartvid-user'], await userKey('u1', env));
    assert.equal(s.h.cookie, undefined);
    assert.equal(s.h.authorization, undefined);
    const cross = await handleProxy(new Request('https://smartvid.app/vidbee/rpc/a', { method: 'POST', body: 'x', headers: { cookie, 'sec-fetch-site': 'cross-site' }, duplex: 'half' }), env);
    assert.equal(cross.status, 403);
    assert.equal(seen.length, 1);
    srv.close();
  });
  it('502 with reconnect when Beam is unreachable; 503 when unconfigured', async () => {
    const env = envOf({ VIDBEE_WEB_URL: 'http://127.0.0.1:1' });
    const cookie = `vidbee_session=${await issueSession('u1', env)}`;
    const down = await handleProxy(new Request('https://smartvid.app/vidbee/', { headers: { cookie } }), env);
    assert.equal(down.status, 502);
    assert.equal((await handleProxy(new Request('https://smartvid.app/vidbee/', { headers: { cookie } }), envOf({ VIDBEE_WEB_URL: '' }))).status, 503);
  });
});
