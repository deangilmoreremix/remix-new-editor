import { describe, it, expect, beforeEach, vi } from 'vitest';

// The account is faked at the network edge only: apiKeyManager and apiKeySync are the real modules.
let uid = 'user_a';
vi.mock('../supabase.js', () => ({
  getClerkSessionToken: vi.fn(async () => (uid ? 'token' : null)),
  getClerkUserId: vi.fn(() => uid),
}));

const KEY_A = 'sk-muapi-aaaaaaaaaa';
const KEY_B = 'sk-muapi-bbbbbbbbbb';
const OPENAI = 'sk-openai-cccccccccc';

// Per-account server store: { [userId]: { [provider]: key } } with the function's GET / PUT / DELETE contract.
let server;
let calls;
let failing;
const fetchStub = async (url, init = {}) => {
  const method = init.method || 'GET';
  const provider = new URL(url, 'http://x').searchParams.get('provider');
  calls.push({ method, provider, body: init.body ? JSON.parse(init.body) : undefined });
  const res = (status, data) => ({ ok: status < 300, status, json: async () => data });
  if (failing) return res(500, { error: 'failed' });
  const mine = (server[uid] ||= {});
  if (method === 'GET') return res(200, { available: server.__available !== false, keys: { ...mine }, unreadable: server.__unreadable || [] });
  if (method === 'PUT') { const b = JSON.parse(init.body); mine[b.provider] = b.key; return res(200, { saved: true }); }
  if (method === 'DELETE') { if (provider) delete mine[provider]; else server[uid] = {}; return res(200, {}); }
  return res(405, {});
};

let manager;
let sync;
const settle = async () => { await sync.syncKeysWithAccount(uid); };
// Lets the queued background pushes finish (they are not awaited by the key windows).
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };

beforeEach(async () => {
  localStorage.clear(); sessionStorage.clear();
  uid = 'user_a'; server = {}; calls = []; failing = false;
  vi.stubGlobal('fetch', vi.fn(fetchStub));
  vi.resetModules();
  ({ apiKeyManager: manager } = await import('../apiKeyManager.js'));
  sync = await import('../apiKeySync.js');
  sync.initAccountKeySync();
});

describe('saving and removing keys', () => {
  it('mirrors a saved key to the account, and a removed key off it', async () => {
    await manager.setMuapiKey(KEY_A);
    await flush();
    expect(server.user_a).toEqual({ muapi: KEY_A });
    manager.clearMuapiKey();
    await flush();
    expect(server.user_a).toEqual({});
  });

  it('does not send a key held only for this tab (persist = false)', async () => {
    await manager.setMuapiKey(KEY_A, false);
    await flush();
    expect(calls).toEqual([]);
  });

  it('keeps the order of a quick save-then-revert (the "Get ready" key check)', async () => {
    await manager.setMuapiKey(KEY_A);
    await manager.setMuapiKey(KEY_B); // a probe key ...
    manager.clearMuapiKey(); // ... rejected, so removed again
    await flush();
    expect(calls.map((c) => c.method)).toEqual(['PUT', 'PUT', 'DELETE']);
    expect(server.user_a).toEqual({});
  });

  it('keeps the key in this browser when the account cannot be reached, and sends it at the next sign-in', async () => {
    failing = true;
    await manager.setMuapiKey(KEY_A);
    await flush();
    expect(manager.getMuapiKey()).toBe(KEY_A);
    failing = false;
    await settle();
    expect(server.user_a).toEqual({ muapi: KEY_A });
  });

  it('keeps a key saved while signed out and sends it at the next sign-in', async () => {
    uid = null;
    await manager.setMuapiKey(KEY_A);
    await flush();
    expect(calls).toEqual([]);
    uid = 'user_a';
    await settle();
    expect(server.user_a).toEqual({ muapi: KEY_A });
  });
});

describe('signing in', () => {
  it('restores the account keys in a browser that has none (new device, cleared storage)', async () => {
    server.user_a = { muapi: KEY_A, openai: OPENAI };
    await settle();
    expect(manager.getMuapiKey()).toBe(KEY_A);
    expect(manager.getOpenAIKey()).toBe(OPENAI);
    expect(localStorage.getItem('muapi_key')).toBeTruthy(); // persisted, not just held in memory
    expect(calls.filter((c) => c.method !== 'GET')).toEqual([]); // nothing was sent back
  });

  it('uploads a key entered before accounts existed', async () => {
    manager.setRemote(null); // as before accounts existed: the key is saved here only
    await manager.setMuapiKey(KEY_A);
    expect(localStorage.getItem('sv_keys_sync')).toBeNull();
    sync.initAccountKeySync();
    await settle();
    expect(server.user_a).toEqual({ muapi: KEY_A });
  });

  it("the account's key wins over a different, already-synced local key (changed on another device)", async () => {
    await manager.setMuapiKey(KEY_A); await flush();
    server.user_a.muapi = KEY_B;
    await settle();
    expect(manager.getMuapiKey()).toBe(KEY_B);
  });

  it('removes a key here that was removed on another device', async () => {
    await manager.setMuapiKey(KEY_A); await flush();
    server.user_a = {}; // removed elsewhere
    await settle();
    expect(manager.getMuapiKey()).toBeNull();
  });

  it('never pulls back a key whose removal has not reached the account yet', async () => {
    await manager.setMuapiKey(KEY_A); await flush();
    failing = true;
    manager.clearMuapiKey(); await flush(); // the DELETE fails
    failing = false;
    expect(server.user_a.muapi).toBe(KEY_A);
    await settle();
    expect(manager.getMuapiKey()).toBeNull();
    expect(server.user_a).toEqual({});
  });

  it('leaves this browser untouched when the account answers an error, is not set up, or cannot read a key', async () => {
    await manager.setMuapiKey(KEY_A); await flush();
    failing = true;
    expect((await sync.syncKeysWithAccount(uid)).status).toBe('error');
    expect(manager.getMuapiKey()).toBe(KEY_A);
    failing = false; server.__available = false;
    vi.resetModules(); // new sync run for the same user
    sync = await import('../apiKeySync.js');
    expect((await sync.syncKeysWithAccount(uid)).status).toBe('unavailable');
    expect(manager.getMuapiKey()).toBe(KEY_A);
    server.__available = true; server.user_a = {}; server.__unreadable = ['muapi'];
    vi.resetModules(); sync = await import('../apiKeySync.js');
    await sync.syncKeysWithAccount(uid);
    expect(manager.getMuapiKey()).toBe(KEY_A); // "could not read" is not "removed"
  });

  it("does not hand one person's keys to the next person who signs in on the same browser", async () => {
    await manager.setMuapiKey(KEY_A); await manager.setOpenAIKey(OPENAI); await flush();
    expect(server.user_a).toEqual({ muapi: KEY_A, openai: OPENAI });
    uid = 'user_b'; server.user_b = { muapi: KEY_B };
    await settle();
    expect(manager.getMuapiKey()).toBe(KEY_B); // their own
    expect(manager.getOpenAIKey()).toBeNull(); // user_a's openai key is gone from this browser ...
    expect(server.user_b).toEqual({ muapi: KEY_B }); // ... and was never uploaded to user_b
    expect(server.user_a).toEqual({ muapi: KEY_A, openai: OPENAI }); // user_a's account still has it
  });

  it('does nothing without a user id', async () => {
    expect((await sync.syncKeysWithAccount('')).status).toBe('unavailable');
    expect(calls).toEqual([]);
  });
});

describe('whenAccountKeysSynced', () => {
  it('resolves at once when Clerk has loaded and nobody is signed in', async () => {
    window.Clerk = { loaded: true, user: null };
    await expect(sync.whenAccountKeysSynced(60_000)).resolves.toBeUndefined();
    delete window.Clerk;
  });

  it('waits for the first sync, and gives up after the timeout', async () => {
    let done = false;
    const waiting = sync.whenAccountKeysSynced(60_000).then(() => { done = true; });
    await flush();
    expect(done).toBe(false);
    server.user_a = { muapi: KEY_A };
    await settle();
    await waiting;
    expect(done).toBe(true);
    vi.resetModules(); sync = await import('../apiKeySync.js');
    await expect(sync.whenAccountKeysSynced(5)).resolves.toBeUndefined();
  });
});
