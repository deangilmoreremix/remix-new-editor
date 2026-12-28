import { describe, it, expect, vi } from 'vitest';
import { createPageDrafts, draftIsNewer, MAX_REVISIONS, MAX_SNAPSHOT_BYTES } from '../pageDrafts.js';
import { createAutosave } from '../autosave.js';

const memoryKv = () => {
  const m = new Map();
  return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async (k) => { m.delete(k); }, m };
};

describe('page drafts', () => {
  it('saves, loads and clears a draft per page', async () => {
    const d = createPageDrafts(memoryKv(), () => 1000);
    expect(await d.saveDraft('p1', { title: 'A', config: { x: 1 } })).toBe(true);
    expect(await d.loadDraft('p1')).toEqual({ savedAt: 1000, title: 'A', config: { x: 1 } });
    expect(await d.loadDraft('p2')).toBeNull();
    await d.clearDraft('p1');
    expect(await d.loadDraft('p1')).toBeNull();
  });
  it('never throws when storage is unavailable', async () => {
    const broken = { get: async () => { throw new Error('blocked'); }, set: async () => { throw new Error('blocked'); }, del: async () => { throw new Error('blocked'); } };
    const d = createPageDrafts(broken);
    expect(await d.saveDraft('p', { title: 't', config: {} })).toBe(false);
    expect(await d.loadDraft('p')).toBeNull();
    expect(await d.listRevisions('p')).toEqual([]);
  });
  it('skips a snapshot that is too large for the device', async () => {
    const d = createPageDrafts(memoryKv());
    const big = { blob: 'x'.repeat(MAX_SNAPSHOT_BYTES + 10) };
    expect(await d.saveDraft('p', { title: 't', config: big })).toBe(false);
    expect(await d.pushRevision('p', { title: 't', config: big })).toBe(false);
  });
  it('keeps newest-first revisions, skips an unchanged one and caps the list', async () => {
    let t = 0;
    const d = createPageDrafts(memoryKv(), () => ++t);
    expect(await d.pushRevision('p', { title: 'T', config: { n: 0 } })).toBe(true);
    expect(await d.pushRevision('p', { title: 'T', config: { n: 0 } })).toBe(false); // identical to the newest
    for (let i = 1; i <= MAX_REVISIONS + 5; i += 1) await d.pushRevision('p', { title: 'T', config: { n: i } });
    const list = await d.listRevisions('p');
    expect(list).toHaveLength(MAX_REVISIONS);
    expect(list[0].config.n).toBe(MAX_REVISIONS + 5);
    expect(list[list.length - 1].config.n).toBe(6);
  });
  it('offers a draft only when it is newer than the saved page and different', () => {
    const page = { title: 'A', config: { x: 1 }, updated_at: new Date(1000).toISOString() };
    expect(draftIsNewer(null, page)).toBe(false);
    expect(draftIsNewer({ savedAt: 500, title: 'B', config: { x: 2 } }, page)).toBe(false); // older than the save
    expect(draftIsNewer({ savedAt: 2000, title: 'A', config: { x: 1 } }, page)).toBe(false); // same content
    expect(draftIsNewer({ savedAt: 2000, title: 'A', config: { x: 2 } }, page)).toBe(true);
    expect(draftIsNewer({ savedAt: 2000, title: 'B', config: { x: 1 } }, page)).toBe(true);
  });
});

describe('autosave', () => {
  const fakeTimers = () => {
    let id = 0; const q = new Map();
    return {
      setTimer: (fn, ms) => { q.set(++id, { fn, ms }); return id; },
      clearTimer: (t) => { q.delete(t); },
      pending: () => [...q.values()],
      runNext: async () => { const [k, v] = [...q.entries()][0]; q.delete(k); await v.fn(); },
    };
  };

  it('waits for a quiet period, then saves once', async () => {
    const tm = fakeTimers(); const run = vi.fn(async () => true); const seen = [];
    const a = createAutosave({ run, onStatus: (s) => seen.push(s), setTimer: tm.setTimer, clearTimer: tm.clearTimer });
    a.schedule(); a.schedule(); a.schedule();
    expect(tm.pending()).toHaveLength(1); // each change restarts the one timer
    expect(run).not.toHaveBeenCalled();
    await tm.runNext();
    expect(run).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(['pending', 'pending', 'pending', 'saving', 'saved']);
  });
  it('saves a change made during a save right after it, never two at once', async () => {
    const tm = fakeTimers(); let release; let inFlight = 0; let peak = 0;
    const run = vi.fn(() => new Promise((res) => { inFlight += 1; peak = Math.max(peak, inFlight); release = () => { inFlight -= 1; res(true); }; }));
    const a = createAutosave({ run, setTimer: tm.setTimer, clearTimer: tm.clearTimer });
    a.schedule();
    const first = tm.runNext();
    a.schedule(); // a change while saving
    release(); await first;
    expect(tm.pending()).toHaveLength(1); // queued, not run in parallel
    const second = tm.runNext();
    release(); await second;
    expect(run).toHaveBeenCalledTimes(2);
    expect(peak).toBe(1);
  });
  it('retries a failed save with a bounded back-off, then reports failed', async () => {
    const tm = fakeTimers(); const seen = []; const run = vi.fn(async () => { throw new Error('offline'); });
    const a = createAutosave({ run, onStatus: (s) => seen.push(s), retryDelays: [10, 20], setTimer: tm.setTimer, clearTimer: tm.clearTimer });
    a.schedule();
    await tm.runNext(); // first try fails -> retrying (10)
    expect(tm.pending()[0].ms).toBe(10);
    await tm.runNext(); // retry 1 fails -> retrying (20)
    expect(tm.pending()[0].ms).toBe(20);
    await tm.runNext(); // retry 2 fails -> out of retries
    expect(tm.pending()).toHaveLength(0);
    expect(seen.at(-1)).toBe('failed');
    expect(run).toHaveBeenCalledTimes(3);
  });
  it('a failed save that later succeeds reports saved and stops retrying', async () => {
    const tm = fakeTimers(); const seen = []; let n = 0;
    const run = vi.fn(async () => (++n >= 2));
    const a = createAutosave({ run, onStatus: (s) => seen.push(s), retryDelays: [5], setTimer: tm.setTimer, clearTimer: tm.clearTimer });
    a.schedule(); await tm.runNext(); await tm.runNext();
    expect(seen.at(-1)).toBe('saved');
    expect(tm.pending()).toHaveLength(0);
  });
  it('flush saves immediately and stop prevents any later save', async () => {
    const tm = fakeTimers(); const run = vi.fn(async () => true);
    const a = createAutosave({ run, setTimer: tm.setTimer, clearTimer: tm.clearTimer });
    a.schedule(); await a.flush();
    expect(run).toHaveBeenCalledTimes(1);
    expect(tm.pending()).toHaveLength(0);
    a.stop(); a.schedule();
    expect(tm.pending()).toHaveLength(0);
  });
});
