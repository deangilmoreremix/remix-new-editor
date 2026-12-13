import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { MuapiClient } from '../lib/muapi.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';

// Every social call (accounts, connect-url, publish, poll) goes through proxyJson.
// The edge proxy has no key of its own, so a call without x-api-key gets a 401
// ("No Muapi API key was provided") for every user.
describe('MuapiClient.proxyJson key header', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ accounts: [] }) });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const sentHeaders = () => fetchMock.mock.calls[0][1].headers;

  test('sends the user\'s Muapi key as x-api-key', async () => {
    vi.spyOn(apiKeyManager, 'getMuapiKey').mockReturnValue('user-muapi-key-123');
    await new MuapiClient().proxyJson('social/ext/accounts?external_user_id=u1', { method: 'GET', generationType: 'list' });
    expect(sentHeaders()['x-api-key']).toBe('user-muapi-key-123');
    expect(sentHeaders()['Content-Type']).toBe('application/json');
  });

  test('sends the key for POST social calls too', async () => {
    vi.spyOn(apiKeyManager, 'getMuapiKey').mockReturnValue('user-muapi-key-123');
    await new MuapiClient().proxyJson('youtube-publish', { params: { a: 1 }, generationType: 'social' });
    expect(sentHeaders()['x-api-key']).toBe('user-muapi-key-123');
  });

  test('sends no key header when none is configured, so the proxy reports the missing key', async () => {
    vi.spyOn(apiKeyManager, 'getMuapiKey').mockReturnValue('');
    await new MuapiClient().proxyJson('social/ext/accounts?external_user_id=u1', { method: 'GET', generationType: 'list' });
    expect(sentHeaders()).toEqual({ 'Content-Type': 'application/json' });
  });
});
