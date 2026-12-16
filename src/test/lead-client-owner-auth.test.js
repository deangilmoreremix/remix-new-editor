// Regression: the owner's lead-capture actions (list, deliveries, signing-secret, integrations, test-webhooks) must be
// sent with the signed-in owner's verified token. supabase-js builds a fresh functions client on every access and sends
// the anonymous key as the Authorization header, and src/lib/supabase.js only puts the token on `rest` and `storage`,
// so the function saw an anonymous caller: it answered the lead list with [] (the Leads table read 0 on production)
// and answered signing-secret / integration-* / test-webhooks with 401 "Sign in ...".
import { describe, test, expect, vi, beforeEach } from 'vitest';

const token = { value: 'owner-verified-jwt' };
vi.mock('../lib/supabase.js', () => ({ getSupabaseAccessToken: vi.fn(async () => token.value) }));

const {
  fetchLeads, fetchLeadRows, fetchDeliveries, fetchSigningSecret, fetchIntegrations, saveIntegration, removeIntegration,
  testWebhooksViaServer, submitLead,
} = await import('../lib/editor/addons/leadClient.js');

const fakeClient = (data) => ({ functions: { invoke: vi.fn(async () => ({ data, error: null })) } });
const lastCall = (client) => client.functions.invoke.mock.calls.at(-1);

describe('owner lead-capture actions carry the verified token', () => {
  beforeEach(() => { token.value = 'owner-verified-jwt'; });

  test.each([
    ['fetchLeadRows (list)', (c) => fetchLeadRows(c, { projectId: 'p1' }), { ok: true, leads: [] }, 'list'],
    ['fetchLeads (list)', (c) => fetchLeads(c, { projectId: 'p1' }), { ok: true, leads: [] }, 'list'],
    ['fetchDeliveries', (c) => fetchDeliveries(c), { ok: true, deliveries: [] }, 'deliveries'],
    ['fetchSigningSecret', (c) => fetchSigningSecret(c), { ok: true, configured: false }, 'signing-secret'],
    ['fetchIntegrations', (c) => fetchIntegrations(c), { ok: true }, 'integration-status'],
    ['saveIntegration', (c) => saveIntegration(c, 'kit', 'k'), { ok: true }, 'integration-save'],
    ['removeIntegration', (c) => removeIntegration(c, 'kit'), { ok: true }, 'integration-remove'],
    ['testWebhooksViaServer', (c) => testWebhooksViaServer(c, ['https://example.com/hook']), { ok: true }, 'test-webhooks'],
  ])('%s sends Authorization: Bearer <token>', async (_name, run, reply, action) => {
    const client = fakeClient(reply);
    await run(client);
    const [fn, options] = lastCall(client);
    expect(fn).toBe('lead-capture');
    expect(options.body.action).toBe(action);
    expect(options.headers).toEqual({ Authorization: 'Bearer owner-verified-jwt' });
  });

  test('the viewer-side lead submit stays anonymous (no Authorization override)', async () => {
    const client = fakeClient({ ok: true, stored: true });
    await submitLead(client, { projectId: 'p1', data: { email: 'a@example.com' } });
    const [, options] = lastCall(client);
    expect(options.headers).toBeUndefined();
  });

  test('without a verified identity the request is unchanged (no headers key)', async () => {
    token.value = null;
    const client = fakeClient({ ok: true, leads: [] });
    await fetchLeadRows(client, { projectId: 'p1' });
    const [, options] = lastCall(client);
    expect(options.headers).toBeUndefined();
    expect(options.body.action).toBe('list');
  });

  test('a token lookup that throws falls back to the plain request', async () => {
    const { getSupabaseAccessToken } = await import('../lib/supabase.js');
    getSupabaseAccessToken.mockRejectedValueOnce(new Error('boom'));
    const client = fakeClient({ ok: true, leads: [] });
    const res = await fetchLeadRows(client, { projectId: 'p1' });
    expect(res.ok).toBe(true);
    expect(lastCall(client)[1].headers).toBeUndefined();
  });

  test('a real supabase-js client puts the owner token on the wire, replacing the anonymous key', async () => {
    const { createClient } = await import('@supabase/supabase-js');
    const seen = [];
    const client = createClient('http://db.test', 'anon-key', {
      global: { fetch: async (url, init) => { seen.push({ url: String(url), headers: new Headers(init?.headers) }); return new Response(JSON.stringify({ ok: true, leads: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }); } },
    });
    await fetchLeadRows(client, { projectId: 'p1' });
    expect(seen[0].url).toContain('/functions/v1/lead-capture');
    expect(seen[0].headers.get('Authorization')).toBe('Bearer owner-verified-jwt');
    expect(seen[0].headers.get('apikey')).toBe('anon-key');
    // and the unchanged behaviour it replaces: without the fix the same call went out as the anonymous key
    token.value = null;
    await fetchLeadRows(client, { projectId: 'p1' });
    expect(seen[1].headers.get('Authorization')).toBe('Bearer anon-key');
  });
});
