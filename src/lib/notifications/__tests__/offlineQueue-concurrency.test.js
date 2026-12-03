import { describe, it, expect } from 'vitest';
import { createOfflineQueue } from '../offlineQueue.js';

// A store whose every call takes a moment, so concurrent callers really interleave (like IndexedDB does).
const slowKv = (withUpdate = false) => {
  const m = new Map(); const wait = () => new Promise((r) => setTimeout(r, 3));
  const kv = { m, get: async (k) => { await wait(); return m.get(k); }, set: async (k, v) => { await wait(); m.set(k, v); }, del: async (k) => { await wait(); m.delete(k); } };
  if (withUpdate) { // like idb-keyval's update(): the read and the write happen in one transaction, one caller at a time
    let lock = Promise.resolve();
    kv.update = (k, fn) => { const run = lock.then(async () => { await wait(); m.set(k, fn(m.get(k))); }); lock = run.catch(() => {}); return run; };
  }
  return kv;
};

describe.each([['a store with atomic update()', true], ['a plain get/set store', false]])('offline queue with %s', (_name, withUpdate) => {
  it('keeps every change when several are queued at the same moment', async () => {
    const q = createOfflineQueue({ kv: slowKv(withUpdate) });
    await Promise.all(Array.from({ length: 8 }, (_, i) => q.enqueue('u', { id: `op${i}`, kind: 'read', ids: [String(i)] })));
    expect(await q.size('u')).toBe(8);
  });
  it('a change queued while a replay is running is not lost', async () => {
    const q = createOfflineQueue({ kv: slowKv(withUpdate) });
    await q.enqueue('u', { id: 'a', kind: 'read', ids: ['1'] }); await q.enqueue('u', { id: 'b', kind: 'read', ids: ['2'] });
    const ran = [];
    const drain = q.drain('u', async (op) => { ran.push(op.id); await new Promise((r) => setTimeout(r, 15)); }); // a slow network call
    await new Promise((r) => setTimeout(r, 8));
    await q.enqueue('u', { id: 'late', kind: 'archive', ids: ['3'] });                                           // queued mid-replay
    const res = await drain;
    expect(ran).toEqual(['a', 'b']); expect(res.done).toBe(2);
    expect(await q.size('u')).toBe(1);                                                                           // only the late one is left
    const second = []; await q.drain('u', async (op) => { second.push(op.id); });
    expect(second).toEqual(['late']);
  });
  it('a failed replay keeps the failed change and everything after it, plus anything queued meanwhile', async () => {
    const q = createOfflineQueue({ kv: slowKv(withUpdate) });
    for (const id of ['1', '2', '3']) await q.enqueue('u', { id, kind: 'read', ids: [id] });
    const drain = q.drain('u', async (op) => { if (op.id === '2') { await new Promise((r) => setTimeout(r, 10)); throw new Error('offline'); } });
    await new Promise((r) => setTimeout(r, 5)); await q.enqueue('u', { id: 'new', kind: 'read', ids: ['9'] });
    expect(await drain).toEqual({ done: 1, left: 3 });
    const left = []; await q.drain('u', async (op) => { left.push(op.id); }); expect(left).toEqual(['2', '3', 'new']);
  });
  it('the same change queued twice at once is stored once, and onQueued fires once for it', async () => {
    let fired = 0; const q = createOfflineQueue({ kv: slowKv(withUpdate), onQueued: () => { fired += 1; } });
    await Promise.all([q.enqueue('u', { id: 'x', kind: 'read' }), q.enqueue('u', { id: 'x', kind: 'read' })]);
    expect(await q.size('u')).toBe(1); expect(fired).toBe(1);
  });
  it('users stay separate and the cap still holds', async () => {
    const q = createOfflineQueue({ kv: slowKv(withUpdate) });
    await Promise.all([q.enqueue('u1', { id: 'a', kind: 'read' }), q.enqueue('u2', { id: 'b', kind: 'read' })]);
    expect(await q.size('u1')).toBe(1); expect(await q.size('u2')).toBe(1);
    const big = createOfflineQueue({ kv: slowKv(withUpdate) });
    await Promise.all(Array.from({ length: 230 }, (_, i) => big.enqueue('u', { id: `o${i}`, kind: 'read' })));
    expect(await big.size('u')).toBe(200);
  });
});
