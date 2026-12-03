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
    s.tick(1100); // progress updates are shown at most once a second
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

describe('shared-hook options: awayOnly, silent, replaces, progress', () => {
  const loc = (pathname) => ({ pathname });
  function mk(over = {}, envOver = {}) {
    const shown = []; const dismissed = [];
    const env = { document: { visibilityState: 'visible' }, navigator: { onLine: true, vibrate: vi.fn(() => true) }, location: loc('/image'), Notification: Object.assign(function N() {}, { permission: 'default' }), ...envOver };
    const client = { rpc: vi.fn(async () => ({ data: 'id', error: null })) };
    const showToast = vi.fn((text, type, dur) => { const el = { spans: [{ textContent: '' }, { textContent: text }], querySelectorAll: () => el.spans }; shown.push({ text, type, dur, el }); return el; });
    const queue = createOfflineQueue({ kv: memKv() });
    let t = 1000;
    const n = createNotifier({ env, getClient: async () => client, getUserId: () => 'u1', showToast, dismissToast: (el) => dismissed.push(el), store: { refresh: vi.fn() }, queue,
      crossTab: null, sound: { play: vi.fn(() => true) }, now: () => t, getPrefs: () => ({ toasts: true, desktop: true, vibrate: true, sound: {} }), ...over });
    return { n, env, client, showToast, shown, dismissed, tick: (ms) => { t += ms; } };
  }
  const EVT = { type: 'studio.image.completed', category: 'image_production', title: 'Image ready', route: '/image', awayOnly: true };

  it('awayOnly: recorded always, but shown only when away (hidden tab or another page)', async () => {
    const watching = mk(); const a = watching.n.notify({ ...EVT, dedupe: 'a' });
    expect(await a.shown).toMatchObject({ toast: false, sound: false }); expect(await a.persisted).toBe(true); expect(watching.showToast).not.toHaveBeenCalled();
    const elsewhere = mk({}, { location: loc('/video') }); const b = elsewhere.n.notify({ ...EVT, dedupe: 'b' });
    expect((await b.shown).toast).toBe(true);
    const sub = mk({}, { location: loc('/image/history') }); expect((await sub.n.notify({ ...EVT, dedupe: 'c' }).shown).toast).toBe(false); // still under /image
    const hidden = mk({}, { document: { visibilityState: 'hidden' }, Notification: Object.assign(function N() {}, { permission: 'granted' }) });
    const reg = { showNotification: vi.fn(async () => {}) }; hidden.env.navigator.serviceWorker = { getRegistration: async () => reg };
    expect((await hidden.n.notify({ ...EVT, dedupe: 'd' }).shown).native).toBe(true);
  });
  it('an alert suppressed because the person is watching (or silent) is still announced to the other tabs, so they do not present the stored copy', async () => {
    const post = vi.fn();
    const watching = mk({ crossTab: { claim: vi.fn(async () => true), post, onMessage: vi.fn() } });
    await watching.n.notify({ ...EVT, dedupe: 'w1' }).shown;
    expect(post).toHaveBeenCalledWith({ t: 'shown', key: 'w1' });
    const post2 = vi.fn(); const quiet = mk({ crossTab: { claim: vi.fn(async () => true), post: post2, onMessage: vi.fn() } });
    await quiet.n.notify({ ...EVT, awayOnly: false, silent: true, dedupe: 'w2' }).shown;
    expect(post2).toHaveBeenCalledWith({ t: 'shown', key: 'w2' });
  });
  it('a route that merely starts with the same letters is not "the same page"', async () => {
    const s = mk({}, { location: loc('/image-to-video') }); expect((await s.n.notify({ ...EVT, dedupe: 'e' }).shown).toast).toBe(true);
  });
  it('an unsafe route is ignored, so the event is simply shown', async () => {
    const s = mk(); expect((await s.n.notify({ ...EVT, route: '//evil.example', dedupe: 'f' }).shown).toast).toBe(true);
  });
  it('silent: recorded in the center only', async () => {
    const s = mk({}, { location: loc('/video') }); const r = s.n.notify({ ...EVT, silent: true, dedupe: 'g' });
    expect(await r.shown).toMatchObject({ toast: false, sound: false, vibrate: false, native: false }); expect(await r.persisted).toBe(true);
  });
  it('a progress toast updates at most once a second, finishes with its final text, then closes by itself', async () => {
    vi.useFakeTimers(); const s = mk({ now: () => Date.now() });
    const P = { type: 'studio.export.progress', category: 'video_production', title: 'Exporting', dedupe: 'exp1' };
    await s.n.notify({ ...P, progress: 0.1 }).shown; expect(s.shown[0].dur).toBe(0);
    vi.advanceTimersByTime(300); await s.n.notify({ ...P, progress: 0.2 }).shown;       // too soon: skipped
    expect(s.shown[0].el.spans[1].textContent).toBe('Exporting');
    vi.advanceTimersByTime(1200); await s.n.notify({ ...P, progress: 0.5 }).shown;
    expect(s.shown[0].el.spans[1].textContent).toBe('Exporting (50%)');
    vi.advanceTimersByTime(10); const done = s.n.notify({ ...P, progress: 1 }); await done.shown;
    expect(s.shown[0].el.spans[1].textContent).toBe('Exporting (100%)'); expect(s.shown).toHaveLength(1);
    expect(s.dismissed).toHaveLength(0); vi.advanceTimersByTime(4100); expect(s.dismissed).toEqual([s.shown[0].el]);
    expect(await done.persisted).toBe(true); expect(s.client.rpc).toHaveBeenCalledTimes(1);   // only the final state was recorded
    vi.useRealTimers();
  });
  it('a job that finishes before any progress toast still gets a toast that closes', async () => {
    vi.useFakeTimers(); const s = mk({ now: () => Date.now() });
    await s.n.notify({ type: 'a.b', title: 'Done', progress: 1, dedupe: 'quick' }).shown;
    expect(s.shown).toHaveLength(1); vi.advanceTimersByTime(4100); expect(s.dismissed).toHaveLength(1); vi.useRealTimers();
  });
  it('a failure can close the job\'s progress toast (replaces) and is recorded under its own key', async () => {
    vi.useFakeTimers(); const s = mk({ now: () => Date.now() });
    await s.n.notify({ type: 'studio.export.progress', title: 'Exporting', progress: 0.3, dedupe: 'exp2' }).shown;
    const f = s.n.notify({ type: 'studio.export.failed', category: 'video_production', priority: 'high', title: 'Export failed', dedupe: 'exp2:failed', replaces: 'exp2' }); await f.shown;
    expect(s.dismissed).toEqual([s.shown[0].el]); expect(s.shown).toHaveLength(2); expect(await f.persisted).toBe(true);
    vi.useRealTimers();
  });
  it('progress without a dismiss function falls back to removing the element', async () => {
    vi.useFakeTimers(); const remove = vi.fn(); const s = mk({ now: () => Date.now(), dismissToast: null });
    s.showToast.mockImplementation(() => ({ remove, querySelectorAll: () => [{ textContent: '' }] }));
    await s.n.notify({ type: 'a.b', title: 'Done', progress: 1, dedupe: 'nodismiss' }).shown; vi.advanceTimersByTime(4100); expect(remove).toHaveBeenCalled(); vi.useRealTimers();
  });
  it('the final event is recorded even right after progress events when no progress toast was shown (the person was watching)', async () => {
    const s = mk(); // visible tab on /image, awayOnly: nothing is shown, but the job must still be recorded
    const P = { type: 'studio.export.progress', category: 'video_production', title: 'Exporting', route: '/image', awayOnly: true, dedupe: 'exp9' };
    for (const p of [0.1, 0.4, 0.8]) { const r = s.n.notify({ ...P, progress: p }); expect(r).not.toBeNull(); expect(await r.persisted).toBe(false); s.tick(300); }
    const done = s.n.notify({ ...P, type: 'studio.export.completed', title: 'Export ready', progress: 1 });
    expect(done).not.toBeNull(); expect(await done.persisted).toBe(true);
    expect(s.client.rpc).toHaveBeenCalledTimes(1); expect(s.client.rpc.mock.calls[0][1]).toMatchObject({ p_type: 'studio.export.completed', p_dedupe: 'exp9' });
    expect(s.n.notify({ ...P, type: 'studio.export.completed', title: 'Export ready', progress: 1 })).toBeNull(); // a repeated final is still a duplicate
  });
});

import { scrub } from '../bus.js';

describe('web and e-mail addresses never reach a notification', () => {
  it('scrub also removes scheme-less website addresses, and leaves ratios, sizes and file names alone', () => {
    expect(scrub('Could not crawl prospect.example.com/about')).toBe('Could not crawl');
    expect(scrub('Failed for acme-dental.io: timeout')).toBe('Failed for: timeout');
    expect(scrub('Could not crawl prospect.museum/about')).toBe('Could not crawl');
    expect(scrub('Could not crawl prospect.example/about')).toBe('Could not crawl');
    expect(scrub('Saved render.webm and notes.txt')).toBe('Saved render.webm and notes.txt');
    expect(scrub('Ratio 16:9, 4.5 MB, clip.mp4, v1.2 done')).toBe('Ratio 16:9, 4.5 MB, clip.mp4, v1.2 done');
    expect(scrub('Saved archive.tar and photo.heic, map.js.map')).toBe('Saved archive.tar and photo.heic, map.js.map');
    expect(scrub('Could not reach prospect.zip/about or shop.mov')).toBe('Could not reach or');
  });
  it('scrub removes addresses and leaves everything else exactly as it was', () => {
    expect(scrub('Failed to crawl https://prospect.example/about: ECONNRESET')).toBe('Failed to crawl ECONNRESET');
    expect(scrub('Could not reach www.acme-dental.com now')).toBe('Could not reach now');
    expect(scrub('Send to owner@prospect.example failed')).toBe('Send to failed');
    expect(scrub('See (https://a.test/x?y=1) and http://b.test, then retry.')).toBe('See and then retry.');
    expect(scrub('Failed: https://secret.example/a')).toBe('Failed');
    for (const plain of ['Render failed: encoder crashed', 'Generation failed: content policy (code 12)', 'Plain message with no address', 'Ratio 16:9, 4.5 MB']) expect(scrub(plain)).toBe(plain);
    expect(scrub(null)).toBe(''); expect(scrub(undefined)).toBe('');
  });
  it('is applied to the title and message of every event, so no hook can leak one however it builds its text', async () => {
    const s = setup();
    const r = s.n.notify({ type: 'studio.image.failed', title: 'Failed: https://secret.example/a', message: 'Error for owner@secret.example at www.secret.example', dedupe: 'leak1' });
    await r.shown; await r.persisted;
    const sent = s.client.rpc.mock.calls[0][1];
    expect(sent.p_title).toBe('Failed'); expect(sent.p_summary).toBe('Error for at');
    expect(JSON.stringify(s.showToast.mock.calls)).not.toContain('secret.example');
    expect(JSON.stringify(s.client.rpc.mock.calls)).not.toContain('secret.example');
  });
  it('an event whose whole title was an address is dropped: nothing readable is left to show', () => {
    expect(setup().n.notify({ type: 'a.b', title: 'https://only-an-address.example', dedupe: 'leak2' })).toBeNull();
  });
});

describe('progress toasts that are already on screen are always finished', () => {
  const loc = (pathname) => ({ pathname });
  function mk2(envOver = {}, prefs = {}) {
    const shown = []; const dismissed = []; const nativeShown = [];
    const env = { document: { visibilityState: 'visible' }, navigator: { onLine: true, vibrate: vi.fn(() => true), serviceWorker: { getRegistration: async () => ({ showNotification: async (...a) => { nativeShown.push(a); } }) } }, location: loc('/video'), Notification: Object.assign(function N() {}, { permission: 'granted' }), ...envOver };
    const sound = { play: vi.fn(() => true) };
    const showToast = vi.fn((text) => { const el = { spans: [{ textContent: '' }, { textContent: text }], querySelectorAll: () => el.spans }; shown.push({ text, el }); return el; });
    let t = 1000;
    const n = createNotifier({ env, getClient: async () => ({ rpc: vi.fn(async () => ({ error: null })) }), getUserId: () => 'u1', showToast, dismissToast: (el) => dismissed.push(el), crossTab: null, sound, now: () => t, getPrefs: () => ({ toasts: true, desktop: true, vibrate: true, sound: {}, ...prefs }) });
    return { n, sound, env, shown, dismissed, nativeShown, showToast, tick: (ms) => { t += ms; } };
  }
  const P = { type: 'studio.export.progress', category: 'video_production', title: 'Exporting', route: '/timeline', awayOnly: true, dedupe: 'e1' };

  it('the person comes back to the page mid-job: the final event still finishes and closes the toast that was shown while they were away', async () => {
    vi.useFakeTimers(); const s = mk2({ location: loc('/video') }); // away from /timeline: the progress toast is shown
    await s.n.notify({ ...P, progress: 0.2 }).shown; expect(s.shown).toHaveLength(1);
    s.env.location = loc('/timeline');                               // back on the page: awayOnly would now hide new events
    await s.n.notify({ ...P, type: 'studio.export.completed', title: 'Export ready', progress: 1 }).shown;
    expect(s.shown).toHaveLength(1); expect(s.shown[0].el.spans[1].textContent).toBe('Export ready (100%)');
    vi.advanceTimersByTime(4100); expect(s.dismissed).toEqual([s.shown[0].el]); vi.useRealTimers();
  });
  it('toast shown while away, tab then hidden before the job ends: the final result is still announced natively and the toast closes', async () => {
    vi.useFakeTimers(); const s = mk2({ location: loc('/video') });
    await s.n.notify({ ...P, progress: 0.2 }).shown; expect(s.shown).toHaveLength(1);
    s.env.document.visibilityState = 'hidden';
    const out = await s.n.notify({ ...P, type: 'studio.export.completed', title: 'Export ready', progress: 1 }).shown;
    expect(out.native).toBe(true); expect(s.nativeShown).toHaveLength(1);
    vi.advanceTimersByTime(4100); expect(s.dismissed).toEqual([s.shown[0].el]); vi.useRealTimers();
  });
  it('toasts off, sound and vibration on: twenty progress ticks make no sound and no vibration; the finish does', async () => {
    const s = mk2({ location: loc('/video') }, { toasts: false });
    for (let i = 0; i < 20; i += 1) { await s.n.notify({ ...P, progress: i / 25 }).shown; s.tick(1100); }
    expect(s.shown).toHaveLength(0); expect(s.env.navigator.vibrate).not.toHaveBeenCalled(); expect(s.sound.play).not.toHaveBeenCalled();
    await s.n.notify({ ...P, type: 'studio.export.completed', title: 'Export ready', progress: 1 }).shown;
    expect(s.sound.play).toHaveBeenCalledTimes(1);        // the result itself is still announced
  });
  it('a failure that is silent (HyperFrames already told the person) still closes the job\'s progress toast', async () => {
    const s = mk2({ location: loc('/video') });
    await s.n.notify({ ...P, progress: 0.4 }).shown;
    await s.n.notify({ type: 'studio.export.failed', category: 'video_production', title: 'Export failed', silent: true, replaces: 'e1', dedupe: 'e1:failed' }).shown;
    expect(s.dismissed).toEqual([s.shown[0].el]); expect(s.shown).toHaveLength(1);                 // closed, and nothing new shown
  });
  it('a failure closes the progress toast even when high-priority-only would hide a normal event', async () => {
    const s = mk2({ location: loc('/video') }, { highPriorityOnly: true });
    await s.n.notify({ ...P, priority: 'high', progress: 0.4 }).shown;
    await s.n.notify({ type: 'studio.export.failed', category: 'video_production', title: 'Export failed', priority: 'normal', replaces: 'e1', dedupe: 'e1:failed' }).shown;
    expect(s.dismissed).toHaveLength(1);
  });
});

describe('a background tab gets one desktop alert for a job, not one per progress tick', () => {
  it('twenty progress ticks and a finish: a single native alert, for the finish', async () => {
    const hidden = { document: { visibilityState: 'hidden' } };
    const nativeShown = [];
    const env = { ...hidden, navigator: { onLine: true, serviceWorker: { getRegistration: async () => ({ showNotification: async (...a) => { nativeShown.push(a); } }) } }, location: { pathname: '/video' }, Notification: Object.assign(function N() {}, { permission: 'granted' }) };
    let t = 1000;
    const n = createNotifier({ env, getClient: async () => ({ rpc: vi.fn(async () => ({ error: null })) }), getUserId: () => 'u1', showToast: vi.fn(), crossTab: null, sound: { play: vi.fn() }, now: () => t, getPrefs: () => ({ toasts: true, desktop: true }) });
    const P = { type: 'studio.export.progress', category: 'video_production', title: 'Exporting', awayOnly: true, route: '/timeline', dedupe: 'bg1' };
    for (let i = 1; i <= 20; i += 1) { const r = n.notify({ ...P, progress: i / 25 }); await r.shown; t += 50; }
    expect(nativeShown).toHaveLength(0);
    await n.notify({ ...P, type: 'studio.export.completed', title: 'Export ready', progress: 1 }).shown;
    expect(nativeShown).toHaveLength(1); expect(nativeShown[0][0]).toBe('Export ready');
  });
});

describe('a burst of progress ticks creates one toast, and nothing is left on screen when the job ends', () => {
  function slowClaim() {
    const shown = []; const dismissed = [];
    const env = { document: { visibilityState: 'visible' }, navigator: { onLine: true }, location: { pathname: '/video' } };
    const showToast = vi.fn((text) => { const el = { spans: [{ textContent: '' }, { textContent: text }], querySelectorAll: () => el.spans }; shown.push(el); return el; });
    const crossTab = { claim: vi.fn(async () => { await new Promise((r) => setTimeout(r, 40)); return true; }), post: vi.fn(), onMessage: vi.fn() }; // the real claim waits 40 ms
    const n = createNotifier({ env, getClient: async () => ({ rpc: vi.fn(async () => ({ error: null })) }), getUserId: () => 'u1', showToast, dismissToast: (el) => dismissed.push(el), crossTab, sound: { play: vi.fn() }, getPrefs: () => ({ toasts: true, sound: {} }), progressEveryMs: 0 });
    return { n, shown, dismissed, showToast };
  }
  const P = { type: 'studio.export.progress', category: 'video_production', title: 'Exporting', route: '/timeline', awayOnly: true, dedupe: 'burst1' };
  const open = (s) => s.shown.filter((el) => !s.dismissed.includes(el));

  it('three ticks before the first toast exists make ONE toast, and completing the job closes it', async () => {
    vi.useFakeTimers();
    const s = slowClaim();
    const a = s.n.notify({ ...P, progress: 0.1 }); const b = s.n.notify({ ...P, progress: 0.2 }); const c = s.n.notify({ ...P, progress: 0.3 });
    await vi.advanceTimersByTimeAsync(100); await Promise.all([a.shown, b.shown, c.shown]);
    expect(s.shown).toHaveLength(1);
    await s.n.notify({ ...P, type: 'studio.export.completed', title: 'Export ready', progress: 1 }).shown;
    await vi.advanceTimersByTimeAsync(4100);
    expect(open(s)).toHaveLength(0);
    vi.useRealTimers();
  });
  it('the job finishing while the first toast is still being created leaves no stray toast', async () => {
    vi.useFakeTimers();
    const s = slowClaim();
    const first = s.n.notify({ ...P, progress: 0.1 });                               // waiting on the claim
    const done = s.n.notify({ ...P, type: 'studio.export.completed', title: 'Export ready', progress: 1 });
    await vi.advanceTimersByTimeAsync(200); await Promise.all([first.shown, done.shown]);
    await vi.advanceTimersByTimeAsync(4100);
    expect(open(s)).toHaveLength(0);                                                 // the progress toast was never created, the final one closed itself
    vi.useRealTimers();
  });
  it('a failure while the first toast is still being created also leaves nothing behind, and a late tick is ignored', async () => {
    vi.useFakeTimers();
    const s = slowClaim();
    const first = s.n.notify({ ...P, progress: 0.1 });
    const failed = s.n.notify({ type: 'studio.export.failed', category: 'video_production', title: 'Export failed', priority: 'high', replaces: 'burst1', dedupe: 'burst1:failed' });
    await vi.advanceTimersByTimeAsync(200); await Promise.all([first.shown, failed.shown]);
    const late = s.n.notify({ ...P, progress: 0.9 }); await vi.advanceTimersByTimeAsync(200); await late.shown;
    await vi.advanceTimersByTimeAsync(4100);
    expect(open(s).map((el) => el.spans[1].textContent)).toEqual(['Export failed']); // the failure itself (a normal toast), no orphaned progress toast
    vi.useRealTimers();
  });
  it('a running tick whose tab goes to the background while it waits for the claim sends no desktop alert', async () => {
    const s = setup({ visible: true });
    s.crossTab.claim = vi.fn(async () => { s.env.document.visibilityState = 'hidden'; return true; });
    const out = await s.n.notify({ ...EVT, type: 'studio.export.progress', progress: 0.4, dedupe: 'bg1' }).shown;
    expect(out.native).toBe(false); expect(s.sw.showNotification).not.toHaveBeenCalled();
  });
});
