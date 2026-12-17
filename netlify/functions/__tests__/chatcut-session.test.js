/**
 * chatcut-session.test.js
 *
 * The ChatCut sign-in endpoint: a customer with SmartVideo full access (or, with CHATCUT_ACCESS=signed_in, any signed-in account) and a
 * Clerk-verified email gets a 60-second signed URL. Clerk's Backend API is faked. Tokens are checked with the POD's own verifier
 * (apps/video-agent-studio/beam/supervisor.mjs), so the two sides cannot drift apart.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHandler, chatcutOrigin, accessMode } from '../chatcut-session.js';
import { verifyToken, userIdFor, createReplayGuard } from '../../../apps/video-agent-studio/beam/supervisor.mjs';

const SECRET = 'x'.repeat(48);
const ORIGIN = 'https://chatcut.smartvid.app';
const NOW = 1_800_000_000_000;
const ENV = { CLERK_SECRET_KEY: 'sk_test', CHATCUT_SSO_SECRET: SECRET, CHATCUT_URL: ORIGIN };

const user = (over = {}) => ({
  id: 'user_123', first_name: 'Dean', last_name: 'R', primary_email_address_id: 'em_1',
  email_addresses: [{ id: 'em_1', email_address: 'Dean@Example.com', verification: { status: 'verified' } }],
  public_metadata: {}, ...over,
});
const fakeFetch = (u, status = 200) => vi.fn(async () => ({ ok: status === 200, status, json: async () => u }));
const PAID = { userId: 'user_123', claims: { fea: 'u:smartvideo_full_access' } };
const call = (handler, auth = PAID) => handler({ httpMethod: 'POST', auth });
const tokenOf = (res) => new URL(JSON.parse(res.body).url).searchParams.get('token');

let saved;
beforeEach(() => { saved = { ...process.env }; Object.assign(process.env, ENV); delete process.env.CHATCUT_ACCESS; });
afterEach(() => { process.env = saved; });

describe('chatcut-session', () => {
  it('rejects non-POST and signed-out callers', async () => {
    const h = createHandler({ fetchImpl: fakeFetch(user()) });
    expect((await h({ httpMethod: 'GET', auth: { userId: 'u' } })).statusCode).toBe(405);
    expect((await h({ httpMethod: 'POST', auth: {} })).statusCode).toBe(401);
  });

  it('is not configured without the SSO secret, a strong one, or an https origin', async () => {
    for (const patch of [{ CHATCUT_SSO_SECRET: '' }, { CHATCUT_SSO_SECRET: 'short' }, { CHATCUT_URL: '', VITE_CHATCUT_URL: '' }, { CHATCUT_URL: 'http://evil.test' }]) {
      Object.assign(process.env, ENV, patch);
      const res = await call(createHandler({ fetchImpl: fakeFetch(user()) }));
      expect(res.statusCode, JSON.stringify(patch)).toBe(503);
    }
  });

  it('refuses a signed-in account without full access (default mode)', async () => {
    const fetchImpl = fakeFetch(user());
    for (const claims of [{}, { fea: 'u:smartagentsdr' }, { fea: 'o:smartvideo_full_access_other' }]) {
      const res = await call(createHandler({ fetchImpl }), { userId: 'user_123', claims });
      expect(res.statusCode, JSON.stringify(claims)).toBe(403);
      expect(JSON.parse(res.body).error).toBe('not_entitled');
    }
  });

  it('lets legacy-access accounts in', async () => {
    const res = await call(createHandler({ fetchImpl: fakeFetch(user({ public_metadata: { legacy_access: true } })) }), { userId: 'user_123', claims: {} });
    expect(res.statusCode).toBe(200);
  });

  it('lets any signed-in account in with CHATCUT_ACCESS=signed_in', async () => {
    process.env.CHATCUT_ACCESS = 'signed_in';
    const res = await call(createHandler({ fetchImpl: fakeFetch(user()) }), { userId: 'user_123', claims: {} });
    expect(res.statusCode).toBe(200);
  });

  it('refuses an unverified email even for a customer with access', async () => {
    const u = user({ email_addresses: [{ id: 'em_1', email_address: 'a@b.test', verification: { status: 'unverified' } }] });
    const res = await call(createHandler({ fetchImpl: fakeFetch(u) }));
    expect(res.statusCode).toBe(403);
    expect(JSON.parse(res.body).error).toBe('email_not_verified');
  });

  it('answers 502 when Clerk is unavailable, and never calls that "not entitled"', async () => {
    expect((await call(createHandler({ fetchImpl: fakeFetch(null, 500) }))).statusCode).toBe(502);
    const noFeature = await call(createHandler({ fetchImpl: fakeFetch(null, 500) }), { userId: 'user_123', claims: {} });
    expect(noFeature.statusCode).toBe(502);
    expect(JSON.parse(noFeature.body).error).toBe('clerk_unavailable');
  });

  it('gives a customer a 60-second URL on the pod that the pod verifies once', async () => {
    const res = await call(createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW }));
    expect(res.statusCode).toBe(200);
    expect(res.headers['Cache-Control']).toBe('no-store');
    const url = new URL(JSON.parse(res.body).url);
    expect(url.origin).toBe(ORIGIN);
    expect(url.pathname).toBe('/__sso');

    const claims = verifyToken(tokenOf(res), SECRET, { now: () => NOW + 30_000 });
    expect(claims).toMatchObject({ v: 1, aud: 'chatcut', iss: 'remix', sub: 'user_123' });
    expect(claims.exp - claims.iat).toBe(60);
    expect(userIdFor(claims.sub, SECRET)).toMatch(/^[a-f0-9]{32}$/);
    // Only the Clerk id travels: no email or name.
    expect(JSON.stringify(claims)).not.toMatch(/example\.com|Dean/i);
    expect(verifyToken(tokenOf(res), SECRET, { now: () => NOW + 61_000 })).toBeNull();
    expect(verifyToken(tokenOf(res), 'y'.repeat(48), { now: () => NOW })).toBeNull();

    const once = createReplayGuard({ now: () => NOW });
    expect(once(claims.jti, claims.exp)).toBe(true);
    expect(once(claims.jti, claims.exp)).toBe(false);
  });

  it('gives different people different workspace ids and each call a fresh token id', async () => {
    const h = createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW });
    const a = verifyToken(tokenOf(await call(h)), SECRET, { now: () => NOW });
    const a2 = verifyToken(tokenOf(await call(h)), SECRET, { now: () => NOW });
    const b = verifyToken(tokenOf(await call(h, { userId: 'user_999', claims: PAID.claims })), SECRET, { now: () => NOW });
    expect(a.jti).not.toBe(a2.jti);
    expect(userIdFor(a.sub, SECRET)).toBe(userIdFor(a2.sub, SECRET));
    expect(userIdFor(a.sub, SECRET)).not.toBe(userIdFor(b.sub, SECRET));
  });
});

describe('helpers', () => {
  it('chatcutOrigin accepts https, and localhost over http only outside production', () => {
    expect(chatcutOrigin({ CHATCUT_URL: 'https://chatcut.smartvid.app/x' })).toBe('https://chatcut.smartvid.app');
    expect(chatcutOrigin({ VITE_CHATCUT_URL: 'https://c.example' })).toBe('https://c.example');
    expect(chatcutOrigin({ CHATCUT_URL: 'http://localhost:8080' })).toBe('http://localhost:8080');
    expect(chatcutOrigin({ CHATCUT_URL: 'http://localhost:8080', CONTEXT: 'production' })).toBeNull();
    expect(chatcutOrigin({ CHATCUT_URL: 'http://evil.test' })).toBeNull();
    expect(chatcutOrigin({})).toBeNull();
  });
  it('accessMode defaults to full', () => {
    expect(accessMode({})).toBe('full');
    expect(accessMode({ CHATCUT_ACCESS: 'signed_in' })).toBe('signed_in');
    expect(accessMode({ CHATCUT_ACCESS: 'anything' })).toBe('full');
  });
});
