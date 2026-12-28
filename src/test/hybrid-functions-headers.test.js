// Regression: the hybrid client's functions.invoke used to forward only `{ body }`, silently dropping per-call headers
// (the owner's Authorization for lead-capture), so the function always saw an anonymous caller.
import { describe, test, expect, vi } from 'vitest';

vi.mock('../lib/offline-storage.js', () => ({ offlineStorage: { getCurrentUserId: () => 'anonymous', exportData: async () => ({}) } }));
vi.mock('../lib/supabase.js', () => ({ primeSupabaseIdentity: async () => null, getSupabaseAccessToken: async () => null }));

const { hybridSupabase } = await import('../lib/hybrid-supabase.js');

describe('hybrid client functions.invoke', () => {
  const online = (invoke) => { hybridSupabase.connectionState = 'online'; hybridSupabase.supabase = { functions: { invoke } }; };

  test('forwards per-call headers to the SDK together with the body', async () => {
    const invoke = vi.fn(async () => ({ data: { ok: true }, error: null }));
    online(invoke);
    const res = await hybridSupabase.functions.invoke('lead-capture', { body: { action: 'list' }, headers: { Authorization: 'Bearer owner' } });
    expect(invoke).toHaveBeenCalledWith('lead-capture', { body: { action: 'list' }, headers: { Authorization: 'Bearer owner' } });
    expect(res.data).toEqual({ ok: true });
  });

  test('without headers the SDK call is exactly as before ({ body } only)', async () => {
    const invoke = vi.fn(async () => ({ data: { ok: true }, error: null }));
    online(invoke);
    await hybridSupabase.functions.invoke('videoagent', { body: { x: 1 } });
    expect(invoke).toHaveBeenCalledWith('videoagent', { body: { x: 1 } });
  });
});
