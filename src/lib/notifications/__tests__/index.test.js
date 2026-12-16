import { describe, it, expect, vi, afterEach } from 'vitest';
import { initNotifications, getNotifications, notify } from '../index.js';

const memKv = () => { const m = new Map(); return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async (k) => { m.delete(k); } }; };
const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };
const tick = () => new Promise((r) => setTimeout(r, 5));

function env(over = {}) {
  const listeners = {}; const swListeners = {}; const swReg = { sync: { register: vi.fn(async () => {}) } };
  return {
    listeners, swListeners, swReg,
    e: {
      document: { visibilityState: 'visible', title: 'App', addEventListener() {}, removeEventListener() {} }, localStorage: mem(), sessionStorage: mem(),
      addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener: vi.fn(),
      navigator: { onLine: true, serviceWorker: { addEventListener: (t, f) => { swListeners[t] = f; }, ready: Promise.resolve(swReg) } },
      ...over,
    },
  };
}
const client = () => ({ rpc: vi.fn(async (n) => ({ data: n === 'owner_unread_by_category' ? [{ category: 'leads', unread: 2 }] : 1, error: null })) });

afterEach(() => { getNotifications()?.destroy(); });

describe('initNotifications', () => {
  it('is a singleton, loads counts for the signed-in owner, and notify() works from anywhere', async () => {
    const { e } = env(); const c = client(); const showToast = vi.fn(() => ({}));
    const n = initNotifications({ getClient: async () => c, getUserId: () => 'u1', showToast, env: e, kv: memKv(), crossTab: null });
    expect(initNotifications({ getClient: async () => c })).toBe(n);
    await tick(); expect(n.store.total).toBe(2);
    const r = notify({ type: 'studio.image.completed', category: 'image_production', title: 'Image ready', dedupe: 'i1', persist: false });
    expect((await r.shown).toast).toBe(true); expect(showToast).toHaveBeenCalled();
  });
  it('notify() before init is a harmless no-op', () => {
    expect(getNotifications()).toBeNull(); expect(notify({ type: 'a.b', title: 't' })).toBeNull();
  });
  it('a different person signing in never inherits the previous account\'s queued changes', async () => {
    const { e } = env(); let uid = 'u1'; const kv = memKv();
    const { createOfflineQueue } = await import('../offlineQueue.js'); const queue = createOfflineQueue({ kv });
    const n = initNotifications({ getClient: async () => client(), getUserId: () => uid, env: e, queue, crossTab: null });
    await tick(); await queue.enqueue('u1', { id: 'a', kind: 'read', ids: ['1'] });
    uid = 'u2'; await n.resync();
    expect(await queue.size('u1')).toBe(0);
    uid = ''; await n.resync(); expect(n.store.total).toBe(0); // signed out: the unread number clears
  });
  it('a service-worker "open this link" click navigates only to same-site links; "sync" replays the queue', async () => {
    const created = []; const doc = { visibilityState: 'visible', title: 'App', addEventListener() {}, removeEventListener() {}, body: { appendChild: () => {} },
      createElement: () => { const a = { click: () => created.push(a.href), remove() {} }; return a; } };
    const { e, swListeners } = env({ document: doc }); const c = client();
    const n = initNotifications({ getClient: async () => c, getUserId: () => 'u1', env: e, kv: memKv(), crossTab: null });
    await tick();
    swListeners.message({ data: { type: 'sv-open-url', url: '/video?id=1' } });
    swListeners.message({ data: { type: 'sv-open-url', url: '//evil.example' } });
    swListeners.message({ data: { type: 'sv-open-url', url: 'https://evil.example' } });
    expect(created).toEqual(['/video?id=1']);
    const before = c.rpc.mock.calls.length; swListeners.message({ data: { type: 'sv-sync' } }); await tick();
    expect(c.rpc.mock.calls.length).toBeGreaterThan(before);
    expect(n).toBeTruthy();
  });
  it('registers Background Sync when a change is queued offline', async () => {
    const { e, swReg } = env({ navigator: undefined });
    const nav = { onLine: false, serviceWorker: { addEventListener() {}, ready: Promise.resolve(swReg) } };
    const n = initNotifications({ getClient: async () => client(), getUserId: () => 'u1', env: { ...e, navigator: nav }, kv: memKv(), crossTab: null });
    await tick();
    await n.queue.enqueue('u1', { id: 'z', kind: 'read', ids: ['1'] }); await tick();
    expect(swReg.sync.register).toHaveBeenCalledWith('sv-notify-sync');
    await n.queue.clear('u1');
  });
  it('device preferences are saved, shared with other tabs, and the title badge follows the unread count', async () => {
    const { e } = env(); const post = vi.fn();
    const n = initNotifications({ getClient: async () => client(), getUserId: () => 'u1', env: e, kv: memKv(), crossTab: { onMessage: () => () => {}, post, claim: async () => true, close() {} } });
    await tick(); expect(e.document.title).toBe('(2) App');
    n.setPrefs({ sound: { volume: 0.2 }, vibrate: false });
    expect(n.getPrefs()).toMatchObject({ vibrate: false, sound: { volume: 0.2, enabled: true } }); expect(post).toHaveBeenCalledWith({ t: 'prefs' });
    n.setPrefs({ badge: false }); expect(e.document.title).toBe('App');
  });
});
