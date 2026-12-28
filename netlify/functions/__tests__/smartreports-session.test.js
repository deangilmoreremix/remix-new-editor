import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import handler, { createHandler, smartreportsOrigin } from '../smartreports-session.mjs';
import { verifyKeyPush, verifyToken } from '../../../apps/smartreports-brand/gateway/ssoToken.mjs';
import { pushUserKey } from '../../../apps/smartreports-brand/gateway/keyPush.mjs';

const SECRET = 'p'.repeat(40);
const env = { SMARTREPORTS_SSO_SECRET: SECRET, SMARTREPORTS_URL: 'https://smartreports.example.com/ignored/path' };
const buyer = async () => ({ ok: true, userId: 'user_1' });
const refuse = (status, error) => async () => ({ ok: false, status, body: { error } });
const post = () => new Request('https://smartvid.app/.netlify/functions/smartreports-session', { method: 'POST' });

describe('smartreports-session', () => {
  it('gives a buyer a one-minute sign-in URL the gateway accepts', async () => {
    const now = () => 1_800_000_000_000;
    const res = await createHandler({ check: buyer, env, now })(post());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const { url } = await res.json();
    const u = new URL(url);
    expect(u.origin).toBe('https://smartreports.example.com');
    expect(u.pathname).toBe('/_gate/exchange');
    const claims = verifyToken(u.searchParams.get('token'), SECRET, now());
    expect(claims.sub).toBe('user_1');
    expect(claims.exp - claims.iat).toBe(60);
    // The gateway refuses it a minute and a half later.
    expect(verifyToken(u.searchParams.get('token'), SECRET, now() + 90_000)).toBeNull();
  });

  it('refuses people who are not signed in or have not bought, and passes on a failed check, without signing anything', async () => {
    for (const [status, error] of [[401, 'SIGN_IN_REQUIRED'], [403, 'PAYMENT_REQUIRED'], [503, 'ACCESS_CHECK_UNAVAILABLE']]) {
      const res = await createHandler({ check: refuse(status, error), env })(post());
      expect(res.status).toBe(status);
      expect((await res.json()).error).toBe(error);
    }
  });

  it('says it is not set up when the secret is weak or the address is missing or not https', async () => {
    for (const patch of [{ SMARTREPORTS_SSO_SECRET: '' }, { SMARTREPORTS_SSO_SECRET: 'short' }, { SMARTREPORTS_URL: '' }, { SMARTREPORTS_URL: 'http://evil.test' }, { SMARTREPORTS_URL: 'nonsense' }]) {
      const res = await createHandler({ check: buyer, env: { ...env, ...patch } })(post());
      expect(res.status).toBe(503);
      expect((await res.json()).error).toBe('not_configured');
    }
  });

  it('only answers POST', async () => {
    const res = await createHandler({ check: buyer, env })(new Request('https://smartvid.app/x', { method: 'GET' }));
    expect(res.status).toBe(405);
  });

  it('allows http only for localhost outside production', () => {
    expect(smartreportsOrigin({ SMARTREPORTS_URL: 'http://localhost:3000' })).toBe('http://localhost:3000');
    expect(smartreportsOrigin({ SMARTREPORTS_URL: 'http://localhost:3000', CONTEXT: 'production' })).toBeNull();
  });

  it("passes the person's own OpenAI key to the pod before returning the URL, and clears it when they have none", async () => {
    const KEY = 'sk-proj-abcdefghijklmnopqrstuvwxyz0123';
    const pushes = [];
    const push = async (p) => { pushes.push(p); return true; };
    const withKey = new Request('https://smartvid.app/x', { method: 'POST', headers: { 'X-OpenAI-Key': KEY } });
    const res = await createHandler({ check: buyer, env, push })(withKey);
    expect(res.status).toBe(200);
    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({ origin: 'https://smartreports.example.com', sub: 'user_1', key: KEY });
    expect(JSON.stringify(await res.clone().json())).not.toContain(KEY);
    await createHandler({ check: buyer, env, push })(post());
    expect(pushes[1].key).toBeNull();
  });

  it('never pushes a key for someone who is refused, and a failed push does not stop the sign-in', async () => {
    const pushes = [];
    const req = () => new Request('https://smartvid.app/x', { method: 'POST', headers: { 'X-OpenAI-Key': 'sk-proj-abcdefghijklmnopqrstuvwxyz0123' } });
    await createHandler({ check: refuse(403, 'PAYMENT_REQUIRED'), env, push: async (p) => { pushes.push(p); } })(req());
    await createHandler({ check: buyer, env: { ...env, SMARTREPORTS_SSO_SECRET: 'short' }, push: async (p) => { pushes.push(p); } })(req());
    expect(pushes).toHaveLength(0);
    const res = await createHandler({ check: buyer, env, push: async () => false })(req());
    expect(res.status).toBe(200);
  });

  it('pushUserKey sends a signed, short-lived, https request the pod accepts, and never throws or leaks the key', async () => {
    const KEY = 'sk-proj-abcdefghijklmnopqrstuvwxyz0123';
    let sent;
    const ok = await pushUserKey({ origin: 'https://smartreports.example.com', secret: SECRET, sub: 'user_1', key: KEY, now: () => 1_800_000_000_000, fetchImpl: async (u, o) => { sent = { u, o }; return { status: 204 }; } });
    expect(ok).toBe(true);
    expect(sent.u).toBe('https://smartreports.example.com/_gate/key');
    const c = verifyKeyPush(sent.o.body, SECRET, 1_800_000_000_000);
    expect(c).toMatchObject({ sub: 'user_1', key: KEY });
    expect(c.exp - c.iat).toBe(60);
    expect(sent.o.redirect).toBe('error');
    expect(await pushUserKey({ origin: 'https://x.test', secret: SECRET, sub: 'u', key: KEY, fetchImpl: async () => { throw new Error(`boom ${KEY}`); } })).toBe(false);
    // A malformed key is never sent: it becomes a clear instead.
    await pushUserKey({ origin: 'https://x.test', secret: SECRET, sub: 'u', key: 'hunter2', now: () => 1_800_000_000_000, fetchImpl: async (u, o) => { sent = o; return { status: 204 }; } });
    expect(verifyKeyPush(sent.body, SECRET, 1_800_000_000_000).key).toBeNull();
  });

  // The function imports _shared copies of the gateway's token files (Netlify bundles the functions folder). They must stay byte-identical,
  // or tokens signed here would stop verifying in the pod.
  it('keeps its _shared token files identical to the gateway originals', () => {
    for (const f of ['ssoToken.mjs', 'keyPush.mjs']) {
      const shared = readFileSync(resolve(process.cwd(), 'netlify/functions/_shared', f), 'utf8');
      const original = readFileSync(resolve(process.cwd(), 'apps/smartreports-brand/gateway', f), 'utf8');
      expect(shared).toBe(original);
    }
  });

  // Netlify calls a default export in a .mjs function with a Request. A Lambda-style (event) handler answers every call with 405.
  it('answers a real Request as a default-exported function and refuses a GET', async () => {
    const res = await handler(new Request('https://smartvid.app/.netlify/functions/smartreports-session', { method: 'GET' }));
    expect(res).toBeInstanceOf(Response);
    expect(res.status).toBe(405);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
