/**
 * smartsales-session.test.js
 *
 * The SmartSales AI sign-in endpoint: only a customer who bought it (Clerk Billing feature `smartsalesai`) or has legacy
 * access, with a Clerk-verified email, gets a 60-second signed URL. Clerk's Backend API is faked. Tokens are checked with the
 * reference verifier that the PHP side mirrors (netlify/functions/_shared/smartsalesToken.js), so the two sides are held to one
 * documented format.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHandler, hasSmartSalesAccess, platformUsageAllowed, smartsalesOrigin, SMARTSALES_FEATURE } from '../smartsales-session.js';
import { verifyToken, createTokenStore, AUDIENCE, AUDIENCE_KEY } from '../_shared/smartsalesToken.js';

const SECRET = 'x'.repeat(48);
const ORIGIN = 'https://smartsales.smartvid.app';
const NOW = 1_800_000_000_000;
const ENV = { CLERK_SECRET_KEY: 'sk_test', SMARTSALES_SSO_SECRET: SECRET, SMARTSALES_URL: ORIGIN };

const user = (over = {}) => ({
  id: 'user_123',
  first_name: 'Dean',
  last_name: 'R',
  primary_email_address_id: 'em_1',
  email_addresses: [{ id: 'em_1', email_address: 'Dean@Example.com', verification: { status: 'verified' } }],
  public_metadata: {},
  ...over,
});
const fakeFetch = (u, status = 200) => vi.fn(async () => ({ ok: status === 200, status, json: async () => u }));
const call = (handler, auth = { userId: 'user_123', claims: { fea: 'u:smartsalesai' } }) => handler({ httpMethod: 'POST', auth });
const tokenOf = (res) => new URL(JSON.parse(res.body).url).searchParams.get('token');

let saved;
beforeEach(() => {
  saved = { ...process.env };
  Object.assign(process.env, ENV);
});
afterEach(() => {
  process.env = saved;
});

describe('smartsales-session', () => {
  it('rejects non-POST and signed-out callers', async () => {
    const h = createHandler({ fetchImpl: fakeFetch(user()) });
    expect((await h({ httpMethod: 'GET', auth: { userId: 'u' } })).statusCode).toBe(405);
    expect((await h({ httpMethod: 'POST', auth: {} })).statusCode).toBe(401);
  });

  it('is not configured without the SSO secret, a strong one, or an https origin', async () => {
    for (const patch of [
      { SMARTSALES_SSO_SECRET: '' },
      { SMARTSALES_SSO_SECRET: 'short' },
      { SMARTSALES_URL: '', VITE_SMARTSALES_URL: '' },
      { SMARTSALES_URL: 'http://evil.test' },
      { SMARTSALES_URL: 'javascript:alert(1)' },
    ]) {
      Object.assign(process.env, ENV, patch);
      const res = await call(createHandler({ fetchImpl: fakeFetch(user()) }));
      expect(res.statusCode, JSON.stringify(patch)).toBe(503);
    }
  });

  it('refuses a customer who has not bought it, including near-miss feature names', async () => {
    const fetchImpl = fakeFetch(user());
    for (const claims of [{}, { fea: 'u:smartvideo_full_access' }, { fea: 'o:smartsalesai_other' }, { fea: 'u:smartsalesai_pro' }]) {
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

  it('gives a buyer a 60-second URL on the app that verifies and expires', async () => {
    const res = await call(createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW }));
    expect(res.statusCode).toBe(200);
    expect(res.headers['Cache-Control']).toBe('no-store');
    const url = new URL(JSON.parse(res.body).url);
    expect(url.origin).toBe(ORIGIN);
    expect(url.pathname).toBe('/api/host/sso/exchange');
    expect(url.searchParams.get('brand')).toBe('remix');

    const verified = verifyToken(tokenOf(res), SECRET, NOW + 1000);
    expect(verified.ok).toBe(true);
    expect(verified.claims).toMatchObject({ v: 1, aud: AUDIENCE, iss: 'remix', sub: 'user_123', email: 'dean@example.com', name: 'Dean R' });
    expect(verified.claims.exp - verified.claims.iat).toBe(60);
    expect(verifyToken(tokenOf(res), SECRET, NOW + 61_000).ok).toBe(false);
  });

  it('also mints a five-minute key token for the cross-origin key push', async () => {
    const res = await call(createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW }));
    const keyToken = JSON.parse(res.body).keyToken;
    expect(typeof keyToken).toBe('string');
    const verified = verifyToken(keyToken, SECRET, NOW + 1000, AUDIENCE_KEY);
    expect(verified.ok).toBe(true);
    expect(verified.claims.aud).toBe(AUDIENCE_KEY);
    expect(verified.claims.exp - verified.claims.iat).toBe(300);
    // It is not a sign-in token: the app's exchange would refuse that audience.
    expect(verifyToken(keyToken, SECRET, NOW + 1000).ok).toBe(false);
  });

  it('every call gets a new single-use token id', async () => {
    const h = createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW });
    const consume = createTokenStore();
    const a = verifyToken(tokenOf(await call(h)), SECRET, NOW);
    const b = verifyToken(tokenOf(await call(h)), SECRET, NOW);
    expect(a.claims.jti).not.toBe(b.claims.jti);
    expect(consume(a.claims.jti, a.claims.exp, NOW)).toBe(true);
    expect(consume(a.claims.jti, a.claims.exp, NOW)).toBe(false);
  });

  it('rejects a token signed with another secret, a tampered body, wrong audience or a future iat', async () => {
    const res = await call(createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW }));
    const token = tokenOf(res);
    expect(verifyToken(token, 'y'.repeat(48), NOW).ok).toBe(false);

    const [body, sig] = token.split('.');
    const tampered = `${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), sub: 'user_evil' })).toString('base64url')}.${sig}`;
    expect(verifyToken(tampered, SECRET, NOW).ok).toBe(false);

    const wrongAud = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), aud: 'otherapp' })).toString('base64url');
    const { createHmac } = await import('node:crypto');
    const signed = `${wrongAud}.${createHmac('sha256', SECRET).update(wrongAud).digest('base64url')}`;
    expect(verifyToken(signed, SECRET, NOW).ok).toBe(false);

    expect(verifyToken(token, SECRET, NOW - 10 * 60_000).ok).toBe(false);
  });

  it('allows legacy_access (the QA test accounts) without the billing feature', async () => {
    const res = await call(createHandler({ fetchImpl: fakeFetch(user({ public_metadata: { legacy_access: true } })) }), {
      userId: 'user_123',
      claims: {},
    });
    expect(res.statusCode).toBe(200);
  });

  it('marks the platform key as not included when the plan allow-list excludes this buyer', async () => {
    process.env.SMARTSALES_PLATFORM_KEY_PLANS = 'smartsalesai_platform,smartsalesai_team';
    const res = await call(createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW }));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).platformKey).toBe(false);

    const included = await call(createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW }), {
      userId: 'user_123',
      claims: { fea: 'u:smartsalesai,u:smartsalesai_team' },
    });
    expect(JSON.parse(included.body).platformKey).toBe(true);
    delete process.env.SMARTSALES_PLATFORM_KEY_PLANS;
  });

  it('never logs the token or the secret', async () => {
    const logged = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args) => logged.push(args.join(' ')));
    const res = await call(createHandler({ fetchImpl: fakeFetch(user()), now: () => NOW }));
    const token = tokenOf(res);
    spy.mockRestore();
    for (const line of logged) {
      expect(line).not.toContain(token);
      expect(line).not.toContain(SECRET);
    }
  });
});

describe('helpers', () => {
  it('hasSmartSalesAccess reads the fea claim with scope prefixes', () => {
    expect(hasSmartSalesAccess({ fea: 'u:smartsalesai,o:team' }, {})).toBe(true);
    expect(hasSmartSalesAccess({ fea: ['smartsalesai'] }, {})).toBe(true);
    expect(hasSmartSalesAccess({ fea: 'u:smartsalesai_pro' }, {})).toBe(false);
    expect(hasSmartSalesAccess({}, { public_metadata: { legacy_access: 'true' } })).toBe(false);
    expect(hasSmartSalesAccess({}, { public_metadata: { legacy_access: true } })).toBe(true);
  });

  it('smartsalesOrigin accepts https, and localhost only outside production', () => {
    expect(smartsalesOrigin({ SMARTSALES_URL: 'https://a.test/x' })).toBe('https://a.test');
    expect(smartsalesOrigin({ VITE_SMARTSALES_URL: 'https://b.test' })).toBe('https://b.test');
    expect(smartsalesOrigin({ SMARTSALES_URL: 'http://localhost:8080' })).toBe('http://localhost:8080');
    expect(smartsalesOrigin({ SMARTSALES_URL: 'http://localhost:8080', CONTEXT: 'production' })).toBeNull();
    expect(smartsalesOrigin({ SMARTSALES_URL: 'http://evil.test' })).toBeNull();
  });

  it('uses the exact billing feature name the Clerk dashboard must carry', () => {
    expect(SMARTSALES_FEATURE).toBe('smartsalesai');
  });

  it('platformUsageAllowed: empty list includes everyone, a list requires one of its features', () => {
    expect(platformUsageAllowed({}, {})).toBe(true);
    expect(platformUsageAllowed({ fea: 'u:smartsalesai' }, { SMARTSALES_PLATFORM_KEY_PLANS: '  ' })).toBe(true);
    expect(platformUsageAllowed({ fea: 'u:smartsalesai' }, { SMARTSALES_PLATFORM_KEY_PLANS: 'smartsalesai_platform' })).toBe(false);
    expect(platformUsageAllowed({ fea: 'u:smartsalesai,u:smartsalesai_platform' }, { SMARTSALES_PLATFORM_KEY_PLANS: 'smartsalesai_platform' })).toBe(true);
    expect(platformUsageAllowed({ fea: ['o:smartsalesai_team'] }, { SMARTSALES_PLATFORM_KEY_PLANS: 'smartsalesai_platform, smartsalesai_team' })).toBe(true);
  });
});
