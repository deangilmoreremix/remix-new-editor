import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const invoke = vi.hoisted(() => vi.fn(async () => ({ data: { imageUrl: 'https://cdn.example/t.png' }, error: null })));
vi.mock('../supabase.js', () => ({
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: null } })) }, functions: { invoke } },
  getSupabaseUrl: () => 'https://x.supabase.co', getSupabaseAnonKey: () => 'anon',
  getClerkUserId: () => (globalThis.window?.Clerk?.user?.id ?? null),
  getClerkSessionToken: async () => 'clerk-token',
}));

import { ThumbnailService } from '../thumbnailService.js';

// Regression: a signed-in Clerk customer has no Supabase Auth session, so saveToStorage threw "User not authenticated" and the
// designer reported "Saved on this device only" without ever calling the server.
describe('ThumbnailService.saveToStorage identity', () => {
  beforeEach(() => { invoke.mockClear(); });
  afterEach(() => { delete globalThis.window?.Clerk; });

  it('saves for a Clerk-signed-in user who has no Supabase Auth session', async () => {
    globalThis.window = globalThis.window || {};
    globalThis.window.Clerk = { user: { id: 'user_abc' } };
    const svc = new ThumbnailService({ templateId: 'library' });
    const out = await svc.saveToStorage({ imageB64: 'AAAA', mime: 'image/png' });
    expect(out.imageUrl).toBe('https://cdn.example/t.png');
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][1].body.userId).toBe('user_abc');
    expect(invoke.mock.calls[0][1].headers.Authorization).toBe('Bearer clerk-token');
  });

  it('still refuses when nobody is signed in', async () => {
    globalThis.window = globalThis.window || {};
    delete globalThis.window.Clerk;
    const svc = new ThumbnailService({ templateId: 'library' });
    await expect(svc.saveToStorage({ imageB64: 'AAAA' })).rejects.toThrow(/not authenticated/i);
    expect(invoke).not.toHaveBeenCalled();
  });
});
