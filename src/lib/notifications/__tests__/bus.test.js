import { describe, it, expect, vi } from 'vitest';
import { createNotifier } from '../bus.js';
import { kindFor } from '../categories.js';
import { createOfflineQueue } from '../offlineQueue.js';

const memKv = () => { const m = new Map(); return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async (k) => { m.delete(k); } }; };
const toastEl = () => { const el = { spans: [{ textContent: '' }, { textContent: '' }], querySelectorAll: () => el.spans }; return el; };

function setup({ visible = true, permission = 'granted', userId = 'u1', rpc, claim = true, online = true, prefs = {}, viewing = false } = {}) {
  const shown = []; const sw = { showNotification: vi.fn(async () => {}) };
  const env = {
    document: { visibilityState: visible ? 'visible' : 'hidden' },
    navigator: { onLine: online, serviceWorker: { getRegistration: async () => sw }, vibrate: vi.fn(() => true) },
    Notification: Object.assign(function N() {}, { permission }),
  };
  const client = { rpc: rpc || vi.fn(async () => ({ data: 'id', error: null })) };
  const showToast = vi.fn((text, type) => { const el = toastEl(); shown.push({ text, type, el }); return el; });
  const sound = { play: vi.fn(() => true) };
  const store = { refresh: vi.fn() };
  const queue = createOfflineQueue({ kv: memKv() });
  const crossTab = { claim: vi.fn(async () => claim), post: vi.fn(), onMessage: vi.fn() };
  let t = 1000;
  const n = createNotifier({ env, getClient: async () => client, getUserId: () => userId, showToast, store, crossTab, sound, queue, now: () => t,
    getPrefs: () => ({ toasts: true, desktop: true, vibrate: true, highPriorityOnly: false, sound: {}, ...prefs }), viewing: () => viewing });
  return { n, env, client, showToast, sound, store, queue, crossTab, sw, shown, tick: (ms) => { t += ms; } };
}
const EVT = { type: 'studio.video.completed', category: 'video_production', title: 'Video ready', message: 'Your export finished', url: '/video?id=1', dedupe: 'exp:1' };

describe('routing', () => {
  it('visible page: toast + sound + vibration, and the event is recorded on the server', async () => {
    const s = setup(); const r = s.n.notify(EVT);
    expect(await r.shown).toMatchObject({ toast: true, sound: true, vibrate: true, native: false });
    expect(s.showToast).toHaveBeenCalledWith('Video ready: Your export finished', 'info', undefined);
    expect(s.sound.play).toHaveBeenCalledWith('complete');
    expect(await r.persisted).toBe(true);
    expect(s.client.rpc).toHaveBeenCalledWith('emit_notification', expect.objectContaining({ p_type: 'studio.video.completed', p_category: 'video_production', p_action_url: '/video?id=1', p_dedupe: 'exp:1' }));
    expect(s.store.refresh).toHaveBeenCalled();
  });
  it('hidden page: a native notification (through the service worker) instead of a toast', async () => {
    const s = setup({ visible: false }); const r = s.n.notify(EVT);
    expect(await r.shown).toMatchObject({ native: true, toast: false, sound: false });
    expect(s.sw.showNotification).toHaveBeenCalledWith('Video ready', expect.objectContaining({ body: 'Your export finished', tag: 'exp:1', data: { url: '/video?id=1', id: 'exp:1' } }));
    expect(s.showToast).not.toHaveBeenCalled();
  });
  it('hidden page without permission, or with desktop alerts off: nothing is shown (and no permission prompt)', async () => {
    for (const o of [{ permission: 'default' }, { permission: 'denied' }, { prefs: { desktop: false } }]) {
      const s = setup({ visible: false, ...o }); const r = s.n.notify(EVT);
      expect(await r.shown).toMatchObject({ native: false, toast: false });
    }
  });
  it('respects the toast, vibrate and high-priority-only switches', async () => {
    const off = setup({ prefs: { toasts: false, vibrate: false } }); const a = await off.n.notify(EVT).shown;
    expect(a).toMatchObject({ toast: false, vibrate: false });
    const hp = setup({ prefs: { highPriorityOnly: true } });
    expect(await hp.n.notify(EVT).shown).toMatchObject({ toast: false, sound: false });
    expect(hp.client.rpc).toHaveBeenCalled(); // still recorded in the center
    const hp2 = setup({ prefs: { highPriorityOnly: true } });
    expect(await hp2.n.notify({ ...EVT, dedupe: 'x', priority: 'high' }).shown).toMatchObject({ toast: true });
  });
  it('a per-category sound switch mutes just that category', async () => {
    const s = setup({ prefs: { sound: { categories: { video_production: false } } } });
    expect((await s.n.notify(EVT).shown).sound).toBe(false);
  });
  it('does not toast when the person is already looking at what it is about', async () => {
    const s = setup({ viewing: true }); expect(await s.n.notify(EVT).shown).toMatchObject({ toast: false });
  });
  it('only one tab shows an event', async () => {
    const s = setup({ claim: false }); expect(await s.n.notify(EVT).shown).toMatchObject({ toast: false, sound: false });
    expect(s.crossTab.post).not.toHaveBeenCalledWith(expect.objectContaining({ t: 'shown' }));
  });
});

describe('duplicates and progress', () => {
  it('the same dedupe key within the window is shown once; after it, again', () => {
    const s = setup();
    expect(s.n.notify(EVT)).not.toBeNull(); expect(s.n.notify(EVT)).toBeNull();
    s.tick(5000); expect(s.n.notify(EVT)).not.toBeNull();
  });
  it('a progress event updates its toast instead of stacking new ones, and records only the final state', async () => {
    const s = setup();
    const first = s.n.notify({ ...EVT, type: 'studio.export.progress', dedupe: 'p1', title: 'Exporting', message: '', progress: 0.1 });
    await first.shown; expect(await first.persisted).toBe(false);
    expect(s.showToast).toHaveBeenCalledWith('Exporting', 'info', 0); // 0 = stays until finished
    const second = s.n.notify({ ...EVT, type: 'studio.export.progress', dedupe: 'p1', title: 'Exporting', message: '', progress: 0.5 });
    await second.shown;
    expect(s.showToast).toHaveBeenCalledTimes(1);
    expect(s.shown[0].el.spans[1].textContent).toBe('Exporting (50%)');
    expect(s.client.rpc).not.toHaveBeenCalled();
    const done = s.n.notify({ ...EVT, dedupe: 'p1', progress: 1 });
    await done.persisted; expect(s.client.rpc).toHaveBeenCalledTimes(1);
  });
  it('isShownHere lets the live bell skip its own toast for an event this browser already presented', async () => {
    const s = setup(); await s.n.notify(EVT).shown;
    expect(s.n.isShownHere('exp:1')).toBe(true); expect(s.n.isShownHere('other')).toBe(false);
  });
});

describe('validation and safety', () => {
  it('rejects a bad type or an empty title, and never throws', () => {
    const s = setup();
    for (const bad of [{}, { type: 'Bad Type', title: 't' }, { type: 'a.b', title: '  ' }, { type: 'a.b' }, null, 'x']) expect(() => s.n.notify(bad)).not.toThrow();
    expect(s.n.notify({ type: 'Bad Type', title: 't' })).toBeNull(); expect(s.n.notify({ type: 'a.b', title: ' ' })).toBeNull();
  });
  it('drops unsafe links and unknown priorities/categories', async () => {
    const s = setup();
    for (const [i, url] of ['//evil.example', '/\\evil', 'https://evil.example', 'javascript:alert(1)'].entries()) {
      await s.n.notify({ ...EVT, dedupe: `u${i}`, url, priority: 'bogus', category: 'BAD CAT' }).persisted;
    }
    for (const call of s.client.rpc.mock.calls) expect(call[1]).toMatchObject({ p_action_url: null, p_priority: 'normal', p_category: 'system' });
  });
  it('persist:false keeps it to this tab', async () => {
    const s = setup(); const r = s.n.notify({ ...EVT, persist: false }); await r.shown;
    expect(await r.persisted).toBe(false); expect(s.client.rpc).not.toHaveBeenCalled();
  });
  it('signed out: shown locally, nothing sent to the server', async () => {
    const s = setup({ userId: '' }); const r = s.n.notify(EVT);
    expect((await r.shown).toast).toBe(true); expect(await r.persisted).toBe(false); expect(s.client.rpc).not.toHaveBeenCalled();
  });
});

describe('offline and failures', () => {
  it('offline: queued as an emit operation (idempotent key) instead of lost', async () => {
    const s = setup({ online: false }); const r = s.n.notify(EVT);
    expect(await r.persisted).toBe(false); expect(s.client.rpc).not.toHaveBeenCalled();
    expect(await s.queue.size('u1')).toBe(1);
    await s.n.notify(EVT); // within the dedupe window it is ignored, and the queue still holds one
    expect(await s.queue.size('u1')).toBe(1);
  });
  it('a failed save is queued; the feature that raised the event is not affected', async () => {
    const s = setup({ rpc: vi.fn(async () => { throw new Error('Failed to fetch'); }) });
    const r = s.n.notify(EVT); await r.shown; expect(await r.persisted).toBe(false); expect(await s.queue.size('u1')).toBe(1);
  });
  it('before the migration is applied the emit function is missing: the toast still works and nothing is queued forever', async () => {
    const s = setup({ rpc: vi.fn(async () => ({ data: null, error: { message: 'function public.emit_notification does not exist' } })) });
    const r = s.n.notify(EVT); expect((await r.shown).toast).toBe(true); expect(await r.persisted).toBe(false); expect(await s.queue.size('u1')).toBe(0);
  });
  it('a throwing toast function does not reach the caller', async () => {
    const s = setup(); s.showToast.mockImplementation(() => { throw new Error('dom'); });
    const r = s.n.notify(EVT); expect(await r.shown).toEqual({}); // swallowed
  });
});

describe('kindFor', () => {
  it('picks a sound/vibration kind from the event', () => {
    expect(kindFor({ type: 'new_lead' })).toBe('lead');
    expect(kindFor({ type: 'x.y', priority: 'urgent' })).toBe('priority');
    expect(kindFor({ type: 'a.b', category: 'hot_prospects', priority: 'high' })).toBe('priority');
    expect(kindFor({ type: 'studio.video.failed' })).toBe('error');
    expect(kindFor({ type: 'post_failed' })).toBe('error');
    expect(kindFor({ type: 'studio.video.completed' })).toBe('complete');
    expect(kindFor({ type: 'a.b' })).toBe('default');
  });
});
