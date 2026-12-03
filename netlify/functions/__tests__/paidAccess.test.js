import { describe, it, expect, vi } from 'vitest';
import { claimsHaveFeature, hasPaidAccess } from '../_shared/paidAccess.js';

const user = (legacy) => ({ ok: true, json: async () => ({ public_metadata: { legacy_access: legacy } }) });

describe('paidAccess', () => {
  it('reads the feature from the fea claim, with or without a scope prefix', () => {
    expect(claimsHaveFeature({ fea: 'u:smartvideo_full_access' })).toBe(true);
    expect(claimsHaveFeature({ fea: ['smartvideo_full_access'] })).toBe(true);
    expect(claimsHaveFeature({ fea: 'u:smartvideo_full_access_lite' })).toBe(false);
    expect(claimsHaveFeature({})).toBe(false);
  });

  it('skips the Clerk lookup when the token already shows the feature', async () => {
    const fetchImpl = vi.fn();
    expect(await hasPaidAccess({ claims: { fea: 'u:smartvideo_full_access' }, userId: 'user_1' }, { fetchImpl, secret: 's' })).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('counts legacy purchases from the Clerk user', async () => {
    const fetchImpl = vi.fn(async () => user(true));
    expect(await hasPaidAccess({ claims: {}, userId: 'user_1' }, { fetchImpl, secret: 's' })).toBe(true);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.clerk.com/v1/users/user_1');
  });

  it('fails closed: no secret, a refused lookup or a thrown fetch is not paid', async () => {
    expect(await hasPaidAccess({ claims: {}, userId: 'user_1' }, { fetchImpl: vi.fn(), secret: '' })).toBe(false);
    expect(await hasPaidAccess({ claims: {}, userId: 'user_1' }, { fetchImpl: vi.fn(async () => ({ ok: false })), secret: 's' })).toBe(false);
    expect(await hasPaidAccess({ claims: {}, userId: 'user_1' }, { fetchImpl: vi.fn(async () => { throw new Error('x'); }), secret: 's' })).toBe(false);
    expect(await hasPaidAccess({ claims: {}, userId: 'user_1' }, { fetchImpl: vi.fn(async () => user('true')), secret: 's' })).toBe(false);
  });

  it('gives up on a Clerk lookup that stalls, so the token exchange still answers', async () => {
    const stalled = (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    const started = Date.now();
    expect(await hasPaidAccess({ claims: {}, userId: 'user_1' }, { fetchImpl: stalled, secret: 's', timeoutMs: 20 })).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
