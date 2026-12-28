/**
 * smartcut-session.test.js
 *
 * The SmartChat editor's sign-in endpoint: only a paid customer (Clerk Billing feature `smartvideo_full_access`, or legacy access) gets a
 * one-use URL on the editor. The token is checked with the editor gate's own verifier, so the two sides cannot drift apart.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHandler, handler, smartcutOrigin } from '../smartcut-session.mjs';
import { verifyToken } from '../../../apps/video-agent-studio/hosted/token.mjs';

const SECRET = 'x'.repeat(48);
const ORIGIN = 'https://editor.example.test';
const ENV = { CLERK_SECRET_KEY: 'sk_test', SMARTCUT_SSO_SECRET: SECRET, SMARTCUT_URL: `${ORIGIN}/` };

const fakeFetch = (metadata = {}, status = 200) => vi.fn(async () => ({ ok: status === 200, status, json: async () => ({ public_metadata: metadata }) }));
const call = (h, claims = { fea: 'u:smartvideo_full_access' }) => h({ httpMethod: 'POST', auth: { userId: 'user_123', claims } });

let saved;
beforeEach(() => { saved = { ...process.env }; Object.assign(process.env, ENV); });
afterEach(() => { process.env = saved; });

describe('smartcut-session', () => {
  it('answers 401 to a signed-out caller and 405 to anything but POST', async () => {
    expect((await handler({ httpMethod: 'POST', headers: {} })).statusCode).toBe(401);
    const h = createHandler({ fetchImpl: fakeFetch() });
    expect((await h({ httpMethod: 'POST', auth: {} })).statusCode).toBe(401);
    expect((await h({ httpMethod: 'GET', auth: { userId: 'u' } })).statusCode).toBe(405);
  });

  it('answers 403 without the paid feature or legacy access', async () => {
    for (const claims of [{}, { fea: 'u:smartagentsdr' }]) {
      const res = await call(createHandler({ fetchImpl: fakeFetch({ legacy_access: false }) }), claims);
      expect(res.statusCode, JSON.stringify(claims)).toBe(403);
      expect(JSON.parse(res.body).error).toBe('not_entitled');
    }
  });

  it('answers 502, not 403, when the purchase cannot be checked', async () => {
    const res = await call(createHandler({ fetchImpl: fakeFetch({}, 500) }), {});
    expect(res.statusCode).toBe(502);
  });

  it('answers 503 when it is not configured', async () => {
    for (const patch of [{ SMARTCUT_SSO_SECRET: '' }, { SMARTCUT_SSO_SECRET: 'short' }, { SMARTCUT_URL: '' }, { SMARTCUT_URL: 'http://evil.test' }]) {
      Object.assign(process.env, ENV, patch);
      const res = await call(createHandler({ fetchImpl: fakeFetch() }));
      expect(res.statusCode, JSON.stringify(patch)).toBe(503);
      expect(JSON.parse(res.body).error).toBe('not_configured');
    }
  });

  it('gives a buyer and a legacy customer an exchange URL the gate accepts', async () => {
    for (const [claims, metadata] of [[{ fea: 'u:smartvideo_full_access' }, {}], [{}, { legacy_access: true }]]) {
      const res = await call(createHandler({ fetchImpl: fakeFetch(metadata) }), claims);
      expect(res.statusCode).toBe(200);
      expect(res.headers['Cache-Control']).toBe('no-store');
      const { url } = JSON.parse(res.body);
      expect(url.startsWith(`${ORIGIN}/_gate/exchange?token=`)).toBe(true);
      const token = new URL(url).searchParams.get('token');
      expect(verifyToken(token, SECRET, ORIGIN)?.sub).toBe('user_123');
      expect(verifyToken(token, SECRET, 'https://other-editor.example.test')).toBeNull();
    }
  });

  it('allows a localhost editor outside production only', () => {
    expect(smartcutOrigin({ SMARTCUT_URL: 'http://localhost:5199' })).toBe('http://localhost:5199');
    expect(smartcutOrigin({ SMARTCUT_URL: 'http://localhost:5199', CONTEXT: 'production' })).toBeNull();
  });
});
