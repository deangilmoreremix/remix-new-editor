import { describe, it, expect, vi } from 'vitest';
import { createCrossTab } from '../crossTab.js';
import { createOfflineQueue } from '../offlineQueue.js';
import { loadDevicePrefs, saveDevicePrefs, normalizeDevicePrefs, PREFS_KEY } from '../prefs.js';

// A tiny in-memory BroadcastChannel hub: every channel with the same name hears the others (not itself).
function hub() {
  const chans = new Map();
  class BC {
    constructor(name) { this.name = name; this.onmessage = null; (chans.get(name) || chans.set(name, new Set()).get(name)).add(this); }
    postMessage(data) { for (const c of chans.get(this.name)) if (c !== this) setTimeout(() => c.onmessage?.({ data: JSON.parse(JSON.stringify(data)) }), 0); }
    close() { chans.get(this.name)?.delete(this); }
  }
  return { BroadcastChannel: BC };
}

describe('crossTab', () => {
  it('delivers messages to the other tabs, not the sender', async () => {
    const env = hub(); const a = createCrossTab({ env }); const b = createCrossTab({ env });
    const gotA = vi.fn(); const gotB = vi.fn(); a.onMessage(gotA); b.onMessage(gotB);
    a.post({ t: 'read', ids: ['1'] });
    await new Promise((r) => setTimeout(r, 10));
    expect(gotB).toHaveBeenCalledWith(expect.objectContaining({ t: 'read', ids: ['1'] }));
    expect(gotA).not.toHaveBeenCalled();
  });
  it('exactly one of several tabs wins a claim', async () => {
    const env = hub(); const tabs = [1, 2, 3].map(() => createCrossTab({ env, claimWaitMs: 30 }));
    const results = await Promise.all(tabs.map((t) => t.claim('evt-1')));
    expect(results.filter(Boolean)).toHaveLength(1);
    const again = await Promise.all(tabs.map((t) => t.claim('evt-2')));
    expect(again.filter(Boolean)).toHaveLength(1);
  });
  it('without BroadcastChannel everything still works and a claim always wins', async () => {
    const t = createCrossTab({ env: {} });
    expect(t.supported).toBe(false);
    expect(await t.claim('x')).toBe(true);
    expect(() => t.post({ t: 'read' })).not.toThrow();
    t.close();
  });
  it('a throwing listener does not stop the others', async () => {
    const env = hub(); const a = createCrossTab({ env }); const b = createCrossTab({ env });
    const ok = vi.fn(); b.onMessage(() => { throw new Error('x'); }); b.onMessage(ok);
    a.post({ t: 'count' }); await new Promise((r) => setTimeout(r, 10));
    expect(ok).toHaveBeenCalled();
  });
});

const memKv = () => { const m = new Map(); return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async (k) => { m.delete(k); }, m }; };

describe('offlineQueue', () => {
  it('queues, dedupes by operation id, and is scoped per user', async () => {
    const q = createOfflineQueue({ kv: memKv() });
    await q.enqueue('u1', { id: 'a', kind: 'read', ids: ['1'] });
    await q.enqueue('u1', { id: 'a', kind: 'read', ids: ['1'] });
    await q.enqueue('u2', { id: 'b', kind: 'archive', ids: ['9'] });
    expect(await q.size('u1')).toBe(1); expect(await q.size('u2')).toBe(1);
    expect(await q.enqueue('', { id: 'x' })).toBe(false); expect(await q.enqueue('u1', {})).toBe(false);
  });
  it('drains in order, and keeps the failed op and everything after it', async () => {
    const q = createOfflineQueue({ kv: memKv() });
    for (const id of ['1', '2', '3']) await q.enqueue('u', { id, kind: 'read', ids: [id] });
    const ran = [];
    const res = await q.drain('u', async (op) => { if (op.id === '2') throw new Error('offline'); ran.push(op.id); });
    expect(ran).toEqual(['1']); expect(res).toEqual({ done: 1, left: 2 });
    const res2 = await q.drain('u', async (op) => { ran.push(op.id); });
    expect(ran).toEqual(['1', '2', '3']); expect(res2).toEqual({ done: 2, left: 0 });
  });
  it('clear() removes only that user, and a broken store never throws', async () => {
    const kv = memKv(); const q = createOfflineQueue({ kv });
    await q.enqueue('u1', { id: 'a', kind: 'read' }); await q.enqueue('u2', { id: 'b', kind: 'read' });
    await q.clear('u1'); expect(await q.size('u1')).toBe(0); expect(await q.size('u2')).toBe(1);
    const broken = createOfflineQueue({ kv: { get: async () => { throw new Error('x'); }, set: async () => { throw new Error('x'); }, del: async () => { throw new Error('x'); } } });
    expect(await broken.enqueue('u', { id: 'a' })).toBe(false); expect(await broken.size('u')).toBe(0);
    await expect(broken.clear('u')).resolves.toBeUndefined();
  });
  it('caps the queue so it cannot grow without limit', async () => {
    const q = createOfflineQueue({ kv: memKv() });
    for (let i = 0; i < 230; i++) await q.enqueue('u', { id: `o${i}`, kind: 'read' });
    expect(await q.size('u')).toBe(200);
  });
});

describe('device prefs', () => {
  const store = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };
  it('defaults, round-trips, clamps volume and ignores junk', () => {
    const s = store();
    expect(loadDevicePrefs(s)).toMatchObject({ toasts: true, desktop: true, vibrate: true, sound: { enabled: true, silent: false } });
    saveDevicePrefs({ sound: { volume: 9, silent: true, categories: { leads: false, 'BAD KEY': true, x: 'no' } }, desktop: false }, s);
    const p = loadDevicePrefs(s);
    expect(p.sound.volume).toBe(1); expect(p.sound.silent).toBe(true); expect(p.sound.categories).toEqual({ leads: false }); expect(p.desktop).toBe(false);
    s.setItem(PREFS_KEY, '{not json'); expect(loadDevicePrefs(s).toasts).toBe(true);
    expect(normalizeDevicePrefs('x').sound.volume).toBe(0.6);
  });
  it('survives a storage that throws', () => {
    const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
    expect(loadDevicePrefs(bad).toasts).toBe(true);
    expect(saveDevicePrefs({ vibrate: false }, bad).vibrate).toBe(false);
  });
});
