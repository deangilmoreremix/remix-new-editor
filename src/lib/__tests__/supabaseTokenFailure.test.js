import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Signed-in session whose token exchange fails: the reason must be reported, not swallowed.
describe('getSupabaseAccessToken failure reasons', () => {
  beforeEach(() => {
    vi.resetModules();
    try { sessionStorage.clear(); } catch { /* ignore */ }
    window.Clerk = { user: { id: 'user_1' }, session: { getToken: async () => 'clerk-jwt' } };
  });
  afterEach(() => { delete window.Clerk; vi.unstubAllGlobals(); });

  const run = async (response) => {
    vi.stubGlobal('fetch', vi.fn(async () => response));
    const m = await import('../supabase.js');
    const token = await m.getSupabaseAccessToken({ forceRefresh: true });
    return { token, reason: m.getTokenExchangeFailure() };
  };

  it('503 names the missing SUPABASE_JWT_SECRET', async () => {
    const r = await run({ ok: false, status: 503, json: async () => ({}) });
    expect(r.token).toBeNull();
    expect(r.reason).toMatch(/SUPABASE_JWT_SECRET/);
  });

  it('401 points at the Clerk configuration', async () => {
    const r = await run({ ok: false, status: 401, json: async () => ({}) });
    expect(r.reason).toMatch(/Clerk/);
  });

  it('404 says the function is not deployed', async () => {
    const r = await run({ ok: false, status: 404, json: async () => ({}) });
    expect(r.reason).toMatch(/not deployed/);
  });

  it('success returns the token and clears the reason', async () => {
    const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }));
    const r = await run({ ok: true, status: 200, json: async () => ({ token: `h.${payload}.s`, expires_in: 3600 }) });
    expect(r.token).toBeTruthy();
    expect(r.reason).toBeNull();
  });
});

// An exchange still running when the account changes must never hand its token to the next account.
describe('getSupabaseAccessToken across an account switch', () => {
  beforeEach(() => {
    vi.resetModules();
    try { sessionStorage.clear(); } catch { /* ignore */ }
  });
  afterEach(() => { delete window.Clerk; vi.unstubAllGlobals(); });

  it('does not share a pending exchange with another account, and drops one whose account changed', async () => {
    const tokenFor = (sub) => `h.${btoa(JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + 3600 }))}.s`;
    let releaseA;
    const aPending = new Promise((r) => { releaseA = r; });
    window.Clerk = { user: { id: 'user_a' }, session: { getToken: async () => 'clerk-a' } };
    vi.stubGlobal('fetch', vi.fn(async (_url, opts) => {
      if (opts.headers.Authorization === 'Bearer clerk-a') {
        await aPending;
        return { ok: true, status: 200, json: async () => ({ token: tokenFor('user_a'), expires_in: 3600 }) };
      }
      return { ok: true, status: 200, json: async () => ({ token: tokenFor('user_b'), expires_in: 3600 }) };
    }));
    const m = await import('../supabase.js');
    const forA = m.getSupabaseAccessToken();
    await new Promise((r) => setTimeout(r, 0));
    window.Clerk = { user: { id: 'user_b' }, session: { getToken: async () => 'clerk-b' } };
    const forB = await m.getSupabaseAccessToken();
    expect(forB).toBe(tokenFor('user_b'));
    releaseA();
    expect(await forA).toBeNull();
    expect(await m.getSupabaseAccessToken()).toBe(tokenFor('user_b'));
  });
});
