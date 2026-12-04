import { describe, it, expect, vi } from 'vitest';
import { createNotificationStore } from '../store.js';
import { createOfflineQueue } from '../offlineQueue.js';

const memKv = () => { const m = new Map(); return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async (k) => { m.delete(k); } }; };

function fakeClient({ counts = [{ category: 'leads', unread: 2 }, { category: 'system', unread: 1 }], failWith = null } = {}) {
  const rpc = vi.fn(async (name) => {
    if (failWith) return { data: null, error: { message: failWith } };
    if (name === 'owner_unread_by_category') return { data: counts, error: null };
    return { data: 1, error: null };
  });
  const calls = [];
  const q = { select() { return q; }, is(...a) { calls.push(['is', ...a]); return q; }, not(...a) { calls.push(['not', ...a]); return q; }, eq(...a) { calls.push(['eq', ...a]); return q; },
    gte(...a) { calls.push(['gte', ...a]); return q; }, lte(...a) { calls.push(['lte', ...a]); return q; }, or(...a) { calls.push(['or', ...a]); return q; }, order() { return q; },
    range(a, b) { calls.push(['range', a, b]); return Promise.resolve({ data: Array.from({ length: 21 }, (_, i) => ({ id: `r${i}` })), error: null }); } };
  return { rpc, from: () => q, calls };
}
const mk = (over = {}) => {
  const client = over.client || fakeClient(); const post = vi.fn(); const onCount = vi.fn();
  const queue = createOfflineQueue({ kv: memKv() });
  const store = createNotificationStore({ getClient: async () => client, getUserId: () => 'u1', crossTab: { post }, queue, onCount, online: () => true, ...over.opts });
  return { client, post, onCount, queue, store };
};

describe('counts', () => {
  it('loads per-category counts and the total, and tells the badge', async () => {
    const { store, onCount } = mk();
    expect(await store.refresh()).toBe(3);
    expect(store.byCategory).toEqual({ leads: 2, system: 1 }); expect(onCount).toHaveBeenLastCalledWith(3);
  });
  it('falls back to the original total RPC when the category function is not applied yet', async () => {
    const client = { rpc: vi.fn(async (n) => (n === 'owner_unread_by_category' ? { data: null, error: { message: 'does not exist' } } : { data: 4, error: null })) };
    const { store } = mk({ client });
    expect(await store.refresh()).toBe(4);
  });
  it('shows nothing when signed out, and keeps the last numbers when offline', async () => {
    const out = mk({ opts: { getUserId: () => '' } }); expect(await out.store.refresh()).toBe(0);
    const { store, client } = mk(); await store.refresh();
    client.rpc.mockRejectedValue(new Error('network')); expect(await store.refresh()).toBe(3);
  });
});

describe('actions', () => {
  const rows = () => [{ id: 'a', category: 'leads', read_at: null }, { id: 'b', category: 'leads', read_at: null }, { id: 'c', category: 'system', read_at: '2026-01-01' }];
  it('mark read: optimistic, only unread rows, one RPC, other tabs told', async () => {
    const { store, client, post } = mk(); await store.refresh();
    const r = rows(); const res = await store.markRead(r);
    expect(res.changed).toBe(2); expect(store.total).toBe(1); expect(store.byCategory.leads).toBe(0);
    expect(r[0].read_at).toBeTruthy();
    expect(client.rpc).toHaveBeenCalledWith('mark_notifications_read', { p_ids: ['a', 'b'] });
    expect(post).toHaveBeenCalledWith({ t: 'read', ids: ['a', 'b'] });
    expect((await store.markRead(r)).changed).toBe(0); // already read: nothing to do
  });
  it('mark unread / archive / restore / delete adjust counts correctly and never go negative', async () => {
    const { store } = mk(); await store.refresh();
    const r = rows();
    await store.markUnread([r[2]]); expect(store.total).toBe(4);
    await store.archive([r[0]]); expect(store.total).toBe(3); // an unread row leaves the count
    await store.restore([r[0]]); expect(store.total).toBe(4);
    await store.remove([r[1]]); expect(store.total).toBe(3);
    const empty = mk({ client: fakeClient({ counts: [] }) }); await empty.store.refresh();
    await empty.store.markRead([{ id: 'z', category: 'leads', read_at: null }]); expect(empty.store.total).toBe(0);
  });
  it('mark all read and clear history', async () => {
    const { store, client } = mk(); await store.refresh();
    await store.markAllRead(); expect(store.total).toBe(0); expect(client.rpc).toHaveBeenCalledWith('mark_notifications_read', { p_ids: null });
    await store.clearHistory(); expect(client.rpc).toHaveBeenCalledWith('delete_notifications', { p_ids: null });
  });
  it('offline: queues the change instead of failing, then replays it once online', async () => {
    let online = false; const { store, queue, client } = mk({ opts: { online: () => online } });
    await store.refresh();
    const res = await store.markRead([{ id: 'a', category: 'leads', read_at: null }]);
    expect(res.queued).toBe(true); expect(await queue.size('u1')).toBe(1);
    client.rpc.mockClear(); online = true;
    expect(await store.flush()).toEqual({ done: 1, left: 0 });
    expect(client.rpc).toHaveBeenCalledWith('mark_notifications_read', { p_ids: ['a'] });
    expect(await queue.size('u1')).toBe(0);
  });
  it('a network failure queues; a server rejection is reported and the counts are re-read', async () => {
    const { store, client, queue } = mk(); await store.refresh();
    client.rpc.mockRejectedValueOnce(new Error('Failed to fetch'));
    expect((await store.markRead([{ id: 'a', category: 'leads', read_at: null }])).queued).toBe(true);
    expect(await queue.size('u1')).toBe(1);
    client.rpc.mockImplementation(async (n) => (n === 'owner_unread_by_category' ? { data: [], error: null } : { data: null, error: { message: 'permission denied' } }));
    await expect(store.markRead([{ id: 'b', category: 'leads', read_at: null }])).rejects.toThrow('permission denied');
  });
  it('flush stops at the first failure and keeps the rest; and does nothing offline or signed out', async () => {
    const { store, queue, client } = mk();
    await queue.enqueue('u1', { id: '1', kind: 'read', ids: ['1'] }); await queue.enqueue('u1', { id: '2', kind: 'archive', ids: ['2'] });
    client.rpc.mockImplementation(async (n) => (n === 'archive_notifications' ? { data: null, error: { message: 'x' } } : { data: 1, error: null }));
    expect(await store.flush()).toEqual({ done: 1, left: 1 });
    expect((await mk({ opts: { online: () => false } }).store.flush())).toEqual({ done: 0, left: 0 });
    expect((await mk({ opts: { getUserId: () => '' } }).store.flush())).toEqual({ done: 0, left: 0 });
  });
  it('replays a recorded event through emit_notification', async () => {
    const { store, queue, client } = mk();
    await queue.enqueue('u1', { id: 'emit:k', kind: 'emit', payload: { p_type: 'a.b', p_title: 't', p_dedupe: 'k' } });
    expect(await store.flush()).toEqual({ done: 1, left: 0 });
    expect(client.rpc).toHaveBeenCalledWith('emit_notification', { p_type: 'a.b', p_title: 't', p_dedupe: 'k' });
  });
});

describe('list', () => {
  it('filters on the server, hides archived by default, and pages', async () => {
    const { store, client } = mk();
    const page = await store.list({ category: 'leads', priority: 'high', unread: true, search: 'ana%,(x)', from: '2026-01-01', offset: 20 });
    expect(page.rows).toHaveLength(20); expect(page.hasMore).toBe(true);
    const names = client.calls.map((c) => JSON.stringify(c));
    expect(names).toContain('["is","archived_at",null]'); expect(names).toContain('["eq","category","leads"]'); expect(names).toContain('["eq","priority","high"]'); expect(names).toContain('["is","read_at",null]');
    expect(names).toContain('["range",20,40]');
    expect(client.calls.find((c) => c[0] === 'or')[1]).toBe('title.ilike.%ana   x %,summary.ilike.%ana   x %'); // % , ( ) are stripped from the search text
    const arch = mk(); await arch.store.list({ archived: true }); expect(arch.client.calls.map((c) => JSON.stringify(c))).toContain('["not","archived_at","is",null]');
  });
});
