/**
 * smartagentsdr-session.test.js
 *
 * The SmartAgentSDR sign-in endpoint: only a customer who bought it (Clerk Billing feature `smartagentsdr`) or has legacy access, with a
 * Clerk-verified email, gets a 60-second signed URL. Clerk's Backend API is faked. Tokens are checked with the POD's own verifier
 * (apps/agentsdr/host/overlay/src/lib/auth/ssoToken.ts), so the two sides cannot drift apart.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHandler, hasAgentsdrAccess, agentsdrOrigin } from '../smartagentsdr-session.js';
import { verifySsoToken, consumeTokenId } from '../../../apps/agentsdr/host/overlay/src/lib/auth/ssoToken.ts';

const SECRET = 'x'.repeat(48);
const ORIGIN = 'https://agentsdr.smartvid.app';
const NOW = 1_800_000_000_000;
const ENV = { CLERK_SECRET_KEY: 'sk_test', SMARTAGENTSDR_SSO_SECRET: SECRET, SMARTAGENTSDR_URL: ORIGIN };

const user = (over = {}) => ({
  id: 'user_123', first_name: 'Dean', last_name: 'R', primary_email_address_id: 'em_1',
  email_addresses: [{ id: 'em_1', email_address: 'Dean@Example.com', verification: { status: 'verified' } }],
  public_metadata: {}, ...over,
});
const fakeFetch = (u, status = 200) => vi.fn(async () => ({ ok: status === 200, status, json: async () => u }));
const call = (handler, auth = { userId: 'user_123', claims: { fea: 'u:smartagentsdr' } }) => handler({ httpMethod: 'POST', auth });
const tokenOf = (res) => new URL(JSON.parse(res.body).url).searchParams.get('token');

let saved;
beforeEach(() => { saved = { ...process.env }; Object.assign(process.env, ENV); });
afterEach(() => { process.env = saved; });

describe('smartagentsdr-session', () => {
  it('rejects non-POST and signed-out callers', async () => {
    const h = createHandler({ fetchImpl: fakeFetch(user()) });
    expect((await h({ httpMethod: 'GET', auth: { userId: 'u' } })).statusCode).toBe(405);
    expect((await h({ httpMethod: 'POST', auth: {} })).statusCode).toBe(401);
  });

  it('is not configured without the SSO secret, a strong one, or an https origin', async () => {
    for (const patch of [{ SMARTAGENTSDR_SSO_SECRET: '' }, { SMARTAGENTSDR_SSO_SECRET: 'short' }, { SMARTAGENTSDR_URL: '', VITE_AGENTSDR_URL: '' }, { SMARTAGENTSDR_URL: 'http://evil.test' }]) {
      Object.assign(process.env, ENV, patch);
      const res = await call(createHandler({ fetchImpl: fakeFetch(user()) }));
      expect(res.statusCode, JSON.stringify(patch)).toBe(503);
    }
  });

  it('refuses a customer who has not bought it', async () => {
    const fetchImpl = fakeFetch(user());
    for (const claims of [{}, { fea: 'u:smartvideo_full_access' }, { fea: 'o:smartagentsdr_other' }]) {
      const res = await call(createHandler({ fetchImpl }), { userId: 'user_123', claims });
      expect(res.statusCode, JSON.stringify(claims)).toBe(403);
      expect(JSON.parse(res.body).error).toBe('not_entitled');
    }
  });

  it('refuses an unverified email even for a customer who bought it', async () => {
    const u = user({ email_addresses: [{ id: 'em_1', email_address: 'a@b.test', verification: { status: 'unverified' } }] });
    const res = await call(createHandler({ fetchImpl: fakeFetch(u) }));
    expect(res.statusCode).toBe(403);
    expect(JSON.parse(res.body).error).toBe('email_not_verified');
  });

  it('answers 502 when Clerk is unavailable', async () => {
    expect((await call(createHandler({ fetchImpl: fakeFetch(null, 500) }))).statusCode).toBe(502);
  });

  it('gives a buyer a 60-second URL on the pod that the pod verifies', async () => {
    const res = await call(createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW }));
    expect(res.statusCode).toBe(200);
    expect(res.headers['Cache-Control']).toBe('no-store');
    const url = new URL(JSON.parse(res.body).url);
    expect(url.origin).toBe(ORIGIN);
    expect(url.pathname).toBe('/api/auth/sso/exchange');
    expect(url.searchParams.get('brand')).toBe('remix');
    const verified = verifySsoToken(tokenOf(res), SECRET, NOW + 1000);
    expect(verified.ok).toBe(true);
    expect(verified.claims).toMatchObject({ v: 1, aud: 'smartagentsdr', iss: 'remix', sub: 'user_123', email: 'dean@example.com', name: 'Dean R' });
    expect(verified.claims.exp - verified.claims.iat).toBe(60);
    expect(verifySsoToken(tokenOf(res), SECRET, NOW + 61_000).ok).toBe(false); // expired
  });

  it('every call gets a new single-use token id', async () => {
    const h = createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW });
    const a = verifySsoToken(tokenOf(await call(h)), SECRET, NOW);
    const b = verifySsoToken(tokenOf(await call(h)), SECRET, NOW);
    expect(a.claims.jti).not.toBe(b.claims.jti);
    expect(consumeTokenId(a.claims.jti, a.claims.exp, NOW)).toBe(true);
    expect(consumeTokenId(a.claims.jti, a.claims.exp, NOW)).toBe(false);
  });

  it('a token signed with another secret is rejected by the pod', async () => {
    const res = await call(createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW }));
    expect(verifySsoToken(tokenOf(res), 'y'.repeat(48), NOW).ok).toBe(false);
  });

  it('allows legacy_access (the QA test accounts) without the billing feature', async () => {
    const res = await call(createHandler({ fetchImpl: fakeFetch(user({ public_metadata: { legacy_access: true } })) }), { userId: 'user_123', claims: {} });
    expect(res.statusCode).toBe(200);
  });
});

describe('helpers', () => {
  it('hasAgentsdrAccess reads the fea claim with scope prefixes', () => {
    expect(hasAgentsdrAccess({ fea: 'u:smartagentsdr,o:team' }, {})).toBe(true);
    expect(hasAgentsdrAccess({ fea: ['smartagentsdr'] }, {})).toBe(true);
    expect(hasAgentsdrAccess({ fea: 'u:smartagentsdr_pro' }, {})).toBe(false);
    expect(hasAgentsdrAccess({}, { public_metadata: { legacy_access: 'true' } })).toBe(false);
  });
  it('agentsdrOrigin accepts https, and localhost only outside production', () => {
    expect(agentsdrOrigin({ SMARTAGENTSDR_URL: 'https://a.test/x' })).toBe('https://a.test');
    expect(agentsdrOrigin({ VITE_AGENTSDR_URL: 'https://b.test' })).toBe('https://b.test');
    expect(agentsdrOrigin({ SMARTAGENTSDR_URL: 'http://localhost:3000' })).toBe('http://localhost:3000');
    expect(agentsdrOrigin({ SMARTAGENTSDR_URL: 'http://localhost:3000', CONTEXT: 'production' })).toBeNull();
    expect(agentsdrOrigin({ SMARTAGENTSDR_URL: 'http://evil.test' })).toBeNull();
    expect(agentsdrOrigin({ SMARTAGENTSDR_URL: 'javascript:alert(1)' })).toBeNull();
  });
});
