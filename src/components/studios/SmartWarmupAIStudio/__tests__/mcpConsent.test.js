import { describe, expect, it, vi } from 'vitest';
import { approve, consentRequest, denyUrl, isSafeRedirect, loadConsent, redirectDestination, SmartWarmupAIConnect } from '../mcpConsent.js';

const params = { response_type: 'code', client_id: 'wmcid_1', redirect_uri: 'http://127.0.0.1:9/cb', scope: 'ai_agent', state: 's1', code_challenge: 'c', code_challenge_method: 'S256', resource: 'x', junk: 'drop' };
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

describe('consentRequest', () => {
  it('keeps only the authorization parameters', () => {
    const r = consentRequest(params);
    expect(r.client_id).toBe('wmcid_1');
    expect(r.junk).toBeUndefined();
  });
  it('is null without a client or a place to send the code', () => {
    expect(consentRequest({ client_id: 'a' })).toBeNull();
    expect(consentRequest({ redirect_uri: 'http://x' })).toBeNull();
    expect(consentRequest({})).toBeNull();
  });
});

describe('redirect safety', () => {
  it('refuses script and local pseudo-schemes', () => {
    for (const u of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'not a url']) expect(isSafeRedirect(u)).toBe(false);
    for (const u of ['http://127.0.0.1:9/cb', 'https://claude.ai/api/mcp/auth_callback', 'cursor://anysphere.cursor-retrieval/oauth']) expect(isSafeRedirect(u)).toBe(true);
  });
  it('words the destination for a person', () => {
    expect(redirectDestination('http://127.0.0.1:9/cb')).toBe('an app on this device');
    expect(redirectDestination('https://claude.ai/cb')).toBe('claude.ai');
    expect(redirectDestination('cursor://x/y')).toBe('the cursor app on this device');
  });
  it('builds the refusal address with the state, and none for an unsafe one', () => {
    expect(denyUrl({ redirect_uri: 'http://127.0.0.1:9/cb', state: 's1' })).toBe('http://127.0.0.1:9/cb?error=access_denied&state=s1');
    expect(denyUrl({ redirect_uri: 'javascript:alert(1)' })).toBeNull();
  });
});

describe('loadConsent and approve', () => {
  const clerk = { session: { getToken: async () => 'clerk-jwt' } };
  it('exchanges the SmartVideo session, then reads the request with the new session', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json(200, { token: { access_token: 'tok' } }))
      .mockResolvedValueOnce(json(200, { name: 'Claude', scopes: ['ai_agent'] }));
    const out = await loadConsent({ request: consentRequest(params), clerk, fetchImpl });
    expect(out).toEqual({ token: 'tok', info: { name: 'Claude', scopes: ['ai_agent'] } });
    expect(fetchImpl.mock.calls[0][0]).toBe('/smartwarmupai-api/v1/auth/clerk');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ token: 'clerk-jwt' });
    expect(fetchImpl.mock.calls[1][0]).toContain('/smartwarmupai-api/v1/oauth/authorize/details?');
    expect(fetchImpl.mock.calls[1][1].headers.Authorization).toBe('Bearer tok');
  });
  it('reports a refusal for missing paid access distinctly', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(403, { code: 'not_entitled' }));
    await expect(loadConsent({ request: consentRequest(params), clerk, fetchImpl })).rejects.toMatchObject({ kind: 'not_entitled' });
  });
  it('needs a signed-in session and a session that needs no extra step', async () => {
    await expect(loadConsent({ request: consentRequest(params), clerk: {}, fetchImpl: vi.fn() })).rejects.toMatchObject({ kind: 'signed_out' });
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { code_required: true }));
    await expect(loadConsent({ request: consentRequest(params), clerk, fetchImpl })).rejects.toMatchObject({ kind: 'failed' });
  });
  it('approve sends the seven fields the backend reads and returns where to go', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { redirect_url: 'http://127.0.0.1:9/cb?code=c&state=s1' }));
    expect(await approve({ request: consentRequest(params), token: 'tok', fetchImpl })).toBe('http://127.0.0.1:9/cb?code=c&state=s1');
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(Object.keys(body).sort()).toEqual(['client_id', 'code_challenge', 'code_challenge_method', 'redirect_uri', 'response_type', 'scope', 'state']);
  });
  it('refuses to go to an unsafe address even if the backend named one', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { redirect_url: 'javascript:alert(1)' }));
    await expect(approve({ request: consentRequest(params), token: 'tok', fetchImpl })).rejects.toMatchObject({ kind: 'failed' });
  });
});

describe('the page', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const deps = (over = {}) => ({
    params, whenClerkReady: async () => ({ user: {}, session: { getToken: async () => 'jwt' } }), hasPaidAccess: () => true,
    waitForBackend: async () => true, openUpgrade: async () => false, navigate: vi.fn(), ...over,
  });
  it('shows the app and scopes, and approving sends the whole window to the client', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json(200, { token: { access_token: 'tok' } }))
      .mockResolvedValueOnce(json(200, { name: 'Claude', scopes: ['read_campaigns'], organization_name: 'Acme', redirect_uri: params.redirect_uri }))
      .mockResolvedValueOnce(json(200, { redirect_url: 'http://127.0.0.1:9/cb?code=c&state=s1' }));
    const d = deps({ fetchImpl });
    const page = SmartWarmupAIConnect(d); await tick(); await tick(); await tick();
    expect(page.textContent).toContain('Claude wants to connect to Acme');
    expect(page.textContent).toContain('read campaigns');
    [...page.querySelectorAll('button')].find((b) => b.textContent === 'Approve').click(); await tick(); await tick();
    expect(d.navigate).toHaveBeenCalledWith('http://127.0.0.1:9/cb?code=c&state=s1');
  });
  it('asks a signed-out visitor to sign in and a non-buyer to unlock, without calling the backend', async () => {
    const fetchImpl = vi.fn();
    let page = SmartWarmupAIConnect(deps({ fetchImpl, whenClerkReady: async () => ({}) })); await tick(); await tick();
    expect(page.textContent).toContain('Sign in to continue');
    page = SmartWarmupAIConnect(deps({ fetchImpl, hasPaidAccess: () => false })); await tick(); await tick();
    expect(page.textContent).toContain('needs SmartVideo full access');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('refuses a link with no client', async () => {
    const page = SmartWarmupAIConnect(deps({ params: {} })); await tick();
    expect(page.textContent).toContain("can't be completed");
  });
  it('cancel sends the refusal back to the client', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json(200, { token: { access_token: 'tok' } }))
      .mockResolvedValueOnce(json(200, { name: 'Claude', scopes: [], redirect_uri: params.redirect_uri, state: 's1' }));
    const d = deps({ fetchImpl });
    const page = SmartWarmupAIConnect(d); await tick(); await tick(); await tick();
    [...page.querySelectorAll('button')].find((b) => b.textContent === 'Cancel').click();
    expect(d.navigate).toHaveBeenCalledWith('http://127.0.0.1:9/cb?error=access_denied&state=s1');
  });
});
