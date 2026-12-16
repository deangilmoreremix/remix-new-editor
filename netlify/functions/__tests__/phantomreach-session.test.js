import { describe, it, expect } from 'vitest';
import { createHandler, phantomreachOrigin } from '../phantomreach-session.mjs';
import { verifyToken } from '../../../apps/phantomreach-brand/gateway/ssoToken.mjs';

const SECRET = 'p'.repeat(40);
const env = { PHANTOMREACH_SSO_SECRET: SECRET, PHANTOMREACH_URL: 'https://phantomreach.example.com/ignored/path' };
const buyer = async () => ({ ok: true, userId: 'user_1' });
const refuse = (status, error) => async () => ({ ok: false, status, body: { error } });
const post = () => new Request('https://smartvid.app/.netlify/functions/phantomreach-session', { method: 'POST' });

describe('phantomreach-session', () => {
  it('gives a buyer a one-minute sign-in URL the gateway accepts', async () => {
    const now = () => 1_800_000_000_000;
    const res = await createHandler({ check: buyer, env, now })(post());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const { url } = await res.json();
    const u = new URL(url);
    expect(u.origin).toBe('https://phantomreach.example.com');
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
    for (const patch of [{ PHANTOMREACH_SSO_SECRET: '' }, { PHANTOMREACH_SSO_SECRET: 'short' }, { PHANTOMREACH_URL: '' }, { PHANTOMREACH_URL: 'http://evil.test' }, { PHANTOMREACH_URL: 'nonsense' }]) {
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
    expect(phantomreachOrigin({ PHANTOMREACH_URL: 'http://localhost:3000' })).toBe('http://localhost:3000');
    expect(phantomreachOrigin({ PHANTOMREACH_URL: 'http://localhost:3000', CONTEXT: 'production' })).toBeNull();
  });
});
