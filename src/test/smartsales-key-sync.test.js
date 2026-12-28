// @vitest-environment jsdom
/**
 * SmartSales AI is BYOK: the key the customer saved in the Settings modal is pushed into the framed app, once per session,
 * with the session cookie. These tests cover the decision table (unchanged / synced / no key / rejected / unsupported /
 * error), that the key never appears in a URL or a log, and the subscription used when the customer edits the key.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { maskKey, syncSmartSalesKey, installSmartSalesKeySync, removeSmartSalesKey } from '../lib/smartsalesKeySync.js';

const ORIGIN = 'https://smartsales.smartvid.app';
const KEY = 'sk-proj-abcdefghijklmnopqrstuvwxyz';
const KT = 'key-token-abc';

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
/** A fetch that answers in order from the given responses; records every call. */
function scripted(...responses) {
  const calls = [];
  const impl = vi.fn(async (url, init = {}) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  return { impl, calls };
}

beforeEach(() => {
  apiKeyManager.clearOpenAIKey();
});
afterEach(() => {
  vi.restoreAllMocks();
  apiKeyManager.clearOpenAIKey();
});

describe('maskKey', () => {
  it('matches the pod mask shape', () => {
    expect(maskKey('sk-proj-abcdefghijklmnop')).toBe('sk-p…mnop');
    expect(maskKey('short')).toBe('…rt');
    expect(maskKey('')).toBeNull();
    expect(maskKey(null)).toBeNull();
  });
});

describe('syncSmartSalesKey', () => {
  it('does nothing when the pod already holds this key', async () => {
    await apiKeyManager.setOpenAIKey(KEY, false);
    const { impl, calls } = scripted(json(200, { configured: true, supported: true, mask: maskKey(KEY), provider: 'openai' }));
    const result = await syncSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: impl });
    expect(result.status).toBe('unchanged');
    expect(calls.length).toBe(1);
    expect(calls[0].init.credentials).toBe('omit');
    expect(calls[0].init.headers.Authorization).toBe(`Bearer ${KT}`);
  });

  it('pushes a different key and reports synced', async () => {
    await apiKeyManager.setOpenAIKey(KEY, false);
    const { impl, calls } = scripted(
      json(200, { configured: false, supported: true }),
      json(200, { configured: true, supported: true, mask: maskKey(KEY), status: 'ok' }),
    );
    const result = await syncSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: impl });
    expect(result).toEqual({ status: 'synced', mask: maskKey(KEY) });
    expect(calls.length).toBe(2);
    expect(calls[1].init.method).toBe('PUT');
    expect(calls[1].init.credentials).toBe('omit');
    expect(calls[1].init.headers.Authorization).toBe(`Bearer ${KT}`);
    expect(calls[1].init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(calls[1].init.body)).toEqual({ key: KEY });
    expect(calls.every((c) => !c.url.includes(KEY))).toBe(true);
  });

  it('reports no_key without pushing when the customer has not saved one', async () => {
    const { impl, calls } = scripted(json(200, { configured: false, supported: true }));
    const result = await syncSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: impl });
    expect(result.status).toBe('no_key');
    expect(calls.length).toBe(1);
  });

  it('treats a 401/403 as a signed-out studio', async () => {
    await apiKeyManager.setOpenAIKey(KEY, false);
    const { impl } = scripted(json(401, { error: 'not_signed_in' }));
    expect((await syncSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: impl })).status).toBe('no_key');
  });

  it('reports rejected on 422 and unsupported when the pod cannot store keys', async () => {
    await apiKeyManager.setOpenAIKey(KEY, false);
    const rejected = scripted(json(200, { configured: false, supported: true }), json(422, { error: 'key_rejected' }));
    expect((await syncSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: rejected.impl })).status).toBe('rejected');

    const unsupported = scripted(json(200, { configured: false, supported: false }));
    expect((await syncSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: unsupported.impl })).status).toBe('unsupported');
  });

  it('reports a transport failure', async () => {
    await apiKeyManager.setOpenAIKey(KEY, false);
    const { impl } = scripted(new Error('offline'));
    const result = await syncSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: impl });
    expect(result.status).toBe('error');
    expect(result.message).toBe('network');
  });

  it('never logs the key', async () => {
    const logged = [];
    for (const method of ['log', 'warn', 'error', 'info']) {
      vi.spyOn(console, method).mockImplementation((...args) => logged.push(args.join(' ')));
    }
    await apiKeyManager.setOpenAIKey(KEY, false);
    const { impl } = scripted(json(200, { configured: false, supported: true }), json(422, { error: 'key_rejected' }));
    await syncSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: impl });
    expect(logged.join('\n')).not.toContain(KEY);
  });
});

describe('installSmartSalesKeySync', () => {
  it('re-runs when the customer saves a key, and stops after unsubscribe', async () => {
    const getKey = vi.fn(() => KEY);
    const fetchImpl = vi.fn(async () => json(200, { configured: true, supported: true, mask: maskKey(KEY) }));
    const onResult = vi.fn();
    const install = installSmartSalesKeySync({ origin: ORIGIN, keyToken: KT, getKey, fetchImpl, onResult });

    install.run();
    await new Promise((r) => setTimeout(r, 0));
    expect(onResult).toHaveBeenCalledWith({ status: 'unchanged', mask: maskKey(KEY) });

    await apiKeyManager.setOpenAIKey(KEY, false); // a save notifies subscribers
    await new Promise((r) => setTimeout(r, 0));
    expect(onResult.mock.calls.length).toBeGreaterThanOrEqual(2);

    const seen = onResult.mock.calls.length;
    install.stop();
    apiKeyManager.clearOpenAIKey();
    await new Promise((r) => setTimeout(r, 0));
    expect(onResult.mock.calls.length).toBe(seen);
  });
});

describe('removeSmartSalesKey', () => {
  it('deletes the pod copy with the short-lived token only, never touching the key saved in Settings', async () => {
    await apiKeyManager.setOpenAIKey(KEY);
    const { impl, calls } = scripted(json(200, { configured: false }));
    const result = await removeSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: impl });
    expect(result).toEqual({ status: 'removed' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${ORIGIN}/api/host/key`);
    expect(calls[0].init.method).toBe('DELETE');
    expect(calls[0].init.credentials).toBe('omit');
    expect(calls[0].init.headers.Authorization).toBe(`Bearer ${KT}`);
    expect(calls[0].url).not.toContain('sk-');
    expect(JSON.stringify(calls[0])).not.toContain(KEY);
    expect(apiKeyManager.getOpenAIKey()).toBe(KEY);
  });

  it('treats a missing key as already removed and reports the other outcomes', async () => {
    expect((await removeSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: scripted(json(404, {})).impl })).status).toBe('removed');
    expect((await removeSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: scripted(json(401, {})).impl })).status).toBe('no_key');
    expect((await removeSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: scripted(json(503, {})).impl })).status).toBe('unsupported');
    expect((await removeSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: scripted(json(500, {})).impl })).status).toBe('error');
    expect((await removeSmartSalesKey({ origin: ORIGIN, keyToken: KT, fetchImpl: scripted(new Error('offline')).impl })).message).toBe('network');
    expect((await removeSmartSalesKey({ origin: ORIGIN, keyToken: '', fetchImpl: vi.fn() })).message).toBe('missing_key_token');
  });
});
