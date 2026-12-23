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
// Per-request controls: `hold` delays a PUT until released, `failPut` makes matching PUTs fail.
let hooks;
const fetchStub = async (url, init = {}) => {
  const method = init.method || 'GET';
  const provider = new URL(url, 'http://x').searchParams.get('provider');
  const sent = init.body ? JSON.parse(init.body) : undefined;
  calls.push({ method, provider, body: sent });
  const res = (status, data) => ({ ok: status < 300, status, json: async () => data });
  if (method === 'PUT' && hooks.hold) { const gate = hooks.hold; hooks.hold = null; await gate; }
  if (failing || (method === 'PUT' && hooks.failPut?.(sent)) || (method === 'DELETE' && hooks.failDelete)) return res(500, { error: 'failed' });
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
  uid = 'user_a'; server = {}; calls = []; failing = false; hooks = {};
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

  it("does not upload one person's keys from a second tab that still holds them (another tab already switched the account)", async () => {
    // This tab synced as user_a and holds the key in memory and tab storage.
    await manager.setMuapiKey(KEY_A); await flush();
    expect(server.user_a).toEqual({ muapi: KEY_A });
    // Meanwhile the OTHER tab saw user_b sign in: it cleared user_a's keys from the shared storage and recorded user_b.
    localStorage.removeItem('muapi_key'); localStorage.removeItem('muapi_key_hash');
    localStorage.setItem('sv_keys_sync', JSON.stringify({ owner: 'user_b', synced: [], dirty: [], removed: [] }));
    uid = 'user_b'; server.user_b = {}; calls = [];
    await settle();
    expect(server.user_b).toEqual({}); // user_a's key never reached user_b's account
    expect(calls.filter((c) => c.method === 'PUT')).toEqual([]);
    expect(manager.getMuapiKey()).toBeNull();
  });

  it('keeps a newer save that has not been delivered when an older save finishes (and the newer one then fails)', async () => {
    let release;
    hooks.hold = new Promise((r) => { release = r; }); // the first PUT stays in flight
    hooks.failPut = (body) => body.key === KEY_B; // the second PUT fails
    await manager.setMuapiKey(KEY_A);
    await manager.setMuapiKey(KEY_B);
    release(); await flush();
    expect(server.user_a).toEqual({ muapi: KEY_A }); // only the older key reached the account so far
    hooks = {};
    await settle();
    expect(manager.getMuapiKey()).toBe(KEY_B); // the account's older key does not overwrite the newer local one
    expect(server.user_a).toEqual({ muapi: KEY_B });
  });

  it("a removal made before the sign-in sync has run never deletes from the NEW account", async () => {
    await manager.setMuapiKey(KEY_A); await flush(); // this browser's keys belong to user_a
    uid = 'user_b'; server.user_b = { muapi: KEY_B }; calls = [];
    manager.clearMuapiKey(); await flush(); // Clear pressed before user_b's keys were reconciled
    expect(calls.filter((c) => c.method === 'DELETE')).toEqual([]);
    expect(server.user_b).toEqual({ muapi: KEY_B });
    await settle();
    expect(manager.getMuapiKey()).toBe(KEY_B); // and user_b's own key is restored as usual
  });

  it('does nothing without a user id', async () => {
    expect((await sync.syncKeysWithAccount('')).status).toBe('unavailable');
    expect(calls).toEqual([]);
  });
});

describe('changes made while the sign-in sync is running', () => {
  it('keeps a save made during the sync pending until it is delivered (and the queued request then fails)', async () => {
    failing = true;
    await manager.setMuapiKey(KEY_A); await flush(); // saved here, not delivered yet
    failing = false;
    let release;
    hooks.hold = new Promise((r) => { release = r; }); // the sync's own upload of KEY_A stays in flight
    const syncing = sync.syncKeysWithAccount(uid);
    await flush();
    hooks.failPut = (body) => body.key === KEY_B; // the save made during the sync will fail to reach the account
    await manager.setMuapiKey(KEY_B);
    release(); await syncing; await flush();
    hooks = {};
    await settle(); // the next sign-in
    expect(manager.getMuapiKey()).toBe(KEY_B); // the account's older key does not replace what the person saved last
    expect(server.user_a).toEqual({ muapi: KEY_B });
  });

  it('keeps a removal made during the sync pending until it is delivered (and the queued DELETE then fails)', async () => {
    await manager.setOpenAIKey(OPENAI); await flush(); // synced, on the account
    failing = true;
    await manager.setMuapiKey(KEY_A); await flush(); // saved here, not delivered yet
    failing = false;
    let release;
    hooks.hold = new Promise((r) => { release = r; }); // the sync's upload of the Muapi key stays in flight
    const syncing = sync.syncKeysWithAccount(uid);
    await flush();
    hooks.failDelete = true;
    manager.clearOpenAIKey(); // cleared during the sync; its DELETE will fail
    release(); await syncing; await flush();
    expect(manager.getOpenAIKey()).toBeNull(); // the sync did not restore it from the account
    hooks = {};
    await settle(); // the next sign-in
    expect(manager.getOpenAIKey()).toBeNull();
    expect(server.user_a.openai).toBeUndefined();
  });

  it('keeps a save made in ANOTHER tab while this tab syncs a provider that was already pending', async () => {
    failing = true;
    await manager.setMuapiKey(KEY_A); await flush(); // already pending: dirty
    failing = false;
    let release;
    hooks.hold = new Promise((r) => { release = r; }); // this tab's upload of KEY_A stays in flight
    const syncing = sync.syncKeysWithAccount(uid);
    await flush();
    // Another tab saves KEY_B now: it writes the shared copy and the shared change count (dirty was already set), and its own
    // upload fails. This tab cannot see that tab's memory.
    await manager.applyRemoteKey('muapi', KEY_B);
    const shared = JSON.parse(localStorage.getItem('sv_keys_sync'));
    shared.rev.muapi = (shared.rev.muapi || 0) + 1;
    localStorage.setItem('sv_keys_sync', JSON.stringify(shared));
    release(); await syncing; await flush();
    await settle(); // the next sign-in
    expect(manager.getMuapiKey()).toBe(KEY_B); // not replaced by the account's older key
    expect(server.user_a.muapi).toBe(KEY_B);
  });

  it('a Clear pressed while a restored key is being written is not undone by the restore', async () => {
    const restoring = manager.applyRemoteKey('muapi', KEY_A);
    manager.clearMuapiKey();
    await restoring;
    expect(manager.getMuapiKey()).toBeNull();
  });

  it('a Save made in ANOTHER tab while a restored key is being written is not replaced by the restore', async () => {
    await manager.setMuapiKey(KEY_B); // stands in for the other tab's save: what it writes to the shared copy
    const otherTabsCopy = localStorage.getItem('muapi_key');
    localStorage.removeItem('muapi_key'); localStorage.removeItem('muapi_key_hash');
    const restoring = manager.applyRemoteKey('muapi', KEY_A); // paused while it hashes ...
    localStorage.setItem('muapi_key', otherTabsCopy); // ... the other tab saves KEY_B
    await restoring;
    expect(manager.getPersistedKeyFor('muapi')).toBe(KEY_B);
  });

  it('saving the SAME key again in another tab (and its upload failing) while a restored key is being written keeps it pending', async () => {
    server.user_a = { muapi: KEY_A }; // the account holds an older key
    failing = true;
    await manager.setMuapiKey(KEY_B); await flush(); // saved here, not delivered yet (pending)
    const restoring = manager.applyRemoteKey('muapi', KEY_A); // paused while it hashes ...
    const shared = JSON.parse(localStorage.getItem('sv_keys_sync')); // ... the other tab saves KEY_B again; its upload fails too
    shared.rev.muapi = (shared.rev.muapi || 0) + 1;
    localStorage.setItem('sv_keys_sync', JSON.stringify(shared));
    await restoring;
    expect(manager.getPersistedKeyFor('muapi')).toBe(KEY_B); // the restore did not replace it
    expect(JSON.parse(localStorage.getItem('sv_keys_sync')).dirty).toEqual(['muapi']); // still pending
    failing = false;
    await settle(); // the next sign-in retries it
    expect(server.user_a.muapi).toBe(KEY_B);
    expect(manager.getMuapiKey()).toBe(KEY_B);
  });

  it('a Save made while a restored key is being written is not replaced by the restore', async () => {
    const restoring = manager.applyRemoteKey('muapi', KEY_A);
    const saving = manager.setMuapiKey(KEY_B);
    await Promise.all([restoring, saving]);
    expect(manager.getMuapiKey()).toBe(KEY_B);
  });
});

describe('pending changes the account cannot read around', () => {
  it('retries a pending removal even when the stored key cannot be read', async () => {
    await manager.setMuapiKey(KEY_A); await flush();
    failing = true;
    manager.clearMuapiKey(); await flush(); // the DELETE fails
    failing = false;
    server.__unreadable = ['muapi'];
    await settle();
    expect(server.user_a.muapi).toBeUndefined();
    expect(manager.getMuapiKey()).toBeNull();
  });

  it('sends a pending replacement key even when the stored key cannot be read', async () => {
    await manager.setMuapiKey(KEY_A); await flush();
    failing = true;
    await manager.setMuapiKey(KEY_B); await flush(); // the PUT fails
    failing = false;
    server.__unreadable = ['muapi'];
    await settle();
    expect(server.user_a.muapi).toBe(KEY_B);
  });
});

describe('keys that are only held for a tab', () => {
  it('does not upload a key that was only tested (Save was never pressed) when signing in', async () => {
    await settle(); // the sign-in sync at page load
    await manager.setMuapiKey(KEY_A, false); // "Test": held for this tab only
    await settle(); // a later sign-in event for the same person
    expect(server.user_a).toEqual({});
    expect(manager.getMuapiKey()).toBe(KEY_A); // still usable in this tab
  });

  it('does not send a tested key in place of the saved one', async () => {
    await manager.setMuapiKey(KEY_A); await flush();
    failing = true;
    await manager.setMuapiKey(KEY_A); await flush(); // saved again, not delivered
    failing = false;
    await manager.setMuapiKey(KEY_B, false); // then a different key is only tested
    await settle();
    expect(server.user_a).toEqual({ muapi: KEY_A });
  });
});

describe('a key removed in another tab', () => {
  it('is not put back on the account by a tab that still holds its own copy', async () => {
    await manager.setMuapiKey(KEY_A); await flush(); // this tab synced and holds the key
    // The OTHER tab cleared the key: the shared copy and the account's copy are gone, and it no longer tracks the provider.
    localStorage.removeItem('muapi_key'); localStorage.removeItem('muapi_key_hash');
    localStorage.setItem('sv_keys_sync', JSON.stringify({ owner: 'user_a', synced: [], dirty: [], removed: [] }));
    server.user_a = {};
    calls = [];
    await settle(); // this tab reconciles later
    expect(server.user_a).toEqual({});
    expect(calls.filter((c) => c.method === 'PUT')).toEqual([]);
  });
});

describe('keys that belong to someone else', () => {
  it('does not give a key saved on a browser with no recorded owner (while the account was down) to the next person who signs in', async () => {
    failing = true;
    await manager.setMuapiKey(KEY_A); await flush(); // user_a saves; the account cannot be reached
    failing = false;
    uid = 'user_b'; server.user_b = {}; calls = [];
    await settle();
    expect(server.user_b).toEqual({}); // user_a's key never reaches user_b's account
    expect(manager.getMuapiKey()).toBeNull();
  });

  it('does not record a removal for someone else’s keys (it would later delete from the new account)', async () => {
    await manager.setMuapiKey(KEY_A); await flush(); // this browser's keys belong to user_a
    uid = 'user_b';
    manager.clearMuapiKey(); await flush();
    expect(JSON.parse(localStorage.getItem('sv_keys_sync')).removed).toEqual([]);
  });

  it('does not record a save for someone else’s keys either', async () => {
    await manager.setMuapiKey(KEY_A); await flush();
    uid = 'user_b';
    await manager.setOpenAIKey(OPENAI); await flush();
    expect(JSON.parse(localStorage.getItem('sv_keys_sync')).dirty).toEqual([]);
  });

  it('removes the previous person’s keys from the browser even when the account cannot be reached', async () => {
    await manager.setMuapiKey(KEY_A); await manager.setPexelsKey('pexels-key-0000'); await flush();
    uid = 'user_b';
    failing = true;
    expect((await sync.syncKeysWithAccount('user_b')).status).toBe('error');
    expect(manager.getMuapiKey()).toBeNull();
    expect(manager.getPexelsKey()).toBeNull();
    failing = false; server.__available = false;
    await manager.setMuapiKey(KEY_B); // user_b's own key afterwards is kept
    expect((await sync.syncKeysWithAccount('user_b')).status).toBe('unavailable');
    expect(manager.getMuapiKey()).toBe(KEY_B);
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
