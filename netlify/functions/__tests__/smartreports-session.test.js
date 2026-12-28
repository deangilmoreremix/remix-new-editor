// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../_shared/clerkAuth.js', () => ({ verifyClerkToken: vi.fn(async (t) => (t === 'good' ? { userId: 'user_1' } : null)) }));
vi.mock('../_shared/keyPush.mjs', () => ({ pushUserKey: vi.fn(async () => {}) }));

const ORIGIN = 'https://reports.test';

describe('smartreports-session', () => {
  beforeEach(() => {
    vi.stubEnv('SMARTREPORTS_SSO_SECRET', 'x'.repeat(48));
    vi.stubEnv('SMARTREPORTS_URL', ORIGIN);
  });
  afterEach(() => vi.unstubAllEnvs());

  // A named `handler` is what makes Netlify pass an event and accept { statusCode, body }.
  it('exports a Lambda-style handler and no default export', async () => {
    const mod = await import('../smartreports-session.mjs');
    expect(typeof mod.handler).toBe('function');
    expect(mod.default).toBeUndefined();
  });

  it('returns a signed gate URL for a signed-in caller', async () => {
    const { handler } = await import('../smartreports-session.mjs');
    const res = await handler({ httpMethod: 'POST', headers: { authorization: 'Bearer good' } });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).url.startsWith(`${ORIGIN}/_gate/exchange?token=`)).toBe(true);
  });

  it('rejects a caller who is not signed in', async () => {
    const { handler } = await import('../smartreports-session.mjs');
    const res = await handler({ httpMethod: 'POST', headers: {} });
    expect(res.statusCode).toBe(401);
  });
});
