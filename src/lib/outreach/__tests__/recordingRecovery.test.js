// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { openJournal, listUnfinished, recoverRecording, discardGroup, discardJournal, withRecoveryClaim, recoverCombined, NS } from '../recordingRecovery.js';

const memoryStore = () => {
  const m = new Map();
  return { m, get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async (k) => { m.delete(k); }, keys: async () => [...m.keys()] };
};
const nav = (usage, quota) => ({ storage: { estimate: async () => ({ usage, quota }) } });
const roomy = nav(0, 100e9);
const blobText = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsText(b); });
const open = (store, extra = {}) => openJournal({ id: 'webcam1000', prefix: 'webcam', mimeType: 'video/webm;codecs=vp9,opus', startedAt: 1000, store, nav: roomy, now: () => 4000, ...extra });

describe('recording recovery journal', () => {
  it('keeps every piece as it arrives and lists the take as unfinished', async () => {
    const store = memoryStore(); const j = await open(store);
    await j.append(new Blob(['aaaa'])); await j.append(new Blob(['bbbbbb']));
    const [g, ...rest] = await listUnfinished({ store, now: 100_000 });
    expect(rest).toEqual([]);
    expect(g).toMatchObject({ startedAt: 1000, kind: 'camera', bytes: 10, live: false, ids: ['webcam1000'] });
    expect(g.durationMs).toBe(3000);
    expect(g.text).toMatch(/Camera recording/); expect(g.text).toMatch(/about 0:03 long/);
  });
  it('recovers the pieces in order as one file with the recorded type', async () => {
    const store = memoryStore(); const j = await open(store);
    await j.append(new Blob(['one-'])); await j.append(new Blob(['two-'])); await j.append(new Blob(['three']));
    const [g] = await listUnfinished({ store, now: 1e6 });
    const r = await recoverRecording(g, { store });
    expect(await blobText(r.blob)).toBe('one-two-three');
    expect(r.blob.type).toBe('video/webm;codecs=vp9,opus');
    expect(r).toMatchObject({ chunks: 3, expected: 3, truncated: false });
  });
  it('recovers only the part before a missing piece, and says so', async () => {
    const store = memoryStore(); const j = await open(store);
    for (const t of ['a', 'b', 'c', 'd']) await j.append(new Blob([t]));
    store.m.delete(`${NS}:chunk:webcam1000:2`);
    const [g] = await listUnfinished({ store, now: 1e6 });
    const r = await recoverRecording(g, { store });
    expect(await blobText(r.blob)).toBe('ab'); expect(r).toMatchObject({ chunks: 2, expected: 4, truncated: true });
  });
  it('fails clearly when the browser cleared the pieces', async () => {
    const store = memoryStore(); const j = await open(store); await j.append(new Blob(['a']));
    const [g] = await listUnfinished({ store, now: 1e6 });
    store.m.delete(`${NS}:chunk:webcam1000:0`);
    await expect(recoverRecording(g, { store })).rejects.toThrow(/could not be read/);
    await expect(recoverRecording(null, { store })).rejects.toThrow(/could not be found/);
  });
  it('does not offer a take that is still being written (maybe in another tab) until it has been quiet a while', async () => {
    const store = memoryStore(); const j = await open(store, { now: () => 50_000 }); await j.append(new Blob(['a']));
    expect((await listUnfinished({ store, now: 52_000 }))[0].live).toBe(true);
    expect((await listUnfinished({ store, now: 70_000 }))[0].live).toBe(false);
  });
  it('groups the files of one take (camera and screen) as one Screen + Camera take; the camera is its main (fallback) file; newest take first', async () => {
    const store = memoryStore();
    const cam = await open(store); const scr = await open(store, { id: 'display1000', prefix: 'display' });
    const old = await open(store, { id: 'audio500', prefix: 'audio', startedAt: 500, mimeType: 'audio/webm' });
    await cam.append(new Blob(['c'])); await scr.append(new Blob(['ss'])); await old.append(new Blob(['o']));
    const list = await listUnfinished({ store, now: 1e6 });
    expect(list.map((g) => g.startedAt)).toEqual([1000, 500]);
    expect(list[0].ids.sort()).toEqual(['display1000', 'webcam1000']); expect(list[0].main.prefix).toBe('webcam'); expect(list[0].kind).toBe('both'); // used to be listed as a plain camera take, so the screen was lost on recovery
    expect(list[1].kind).toBe('audio');
    expect(await discardGroup(list[0], { store })).toBe(true);
    expect((await listUnfinished({ store, now: 1e6 })).map((g) => g.startedAt)).toEqual([500]);
    expect([...store.m.keys()].some((k) => k.includes('webcam1000') || k.includes('display1000'))).toBe(false);
  });
  it('discarding a journal removes every piece and its record', async () => {
    const store = memoryStore(); const j = await open(store);
    await j.append(new Blob(['a'])); await j.append(new Blob(['b']));
    await j.discard();
    expect(store.m.size).toBe(0);
    await j.append(new Blob(['late'])); // a piece arriving after the take was thrown away is not kept
    expect(store.m.size).toBe(0);
  });
  it('cleans away empty and completed records, and records of another scope are left alone', async () => {
    const store = memoryStore(); await open(store); // opened, nothing written
    store.m.set(`${NS}:meta:other`, { id: 'other', scope: 'somewhere-else', startedAt: 1, chunks: 1, lastChunkAt: 1 });
    expect(await listUnfinished({ store, now: 1e6 })).toEqual([]);
    expect(store.m.has(`${NS}:meta:webcam1000`)).toBe(false); expect(store.m.has(`${NS}:meta:other`)).toBe(true);
    store.m.set(`${NS}:meta:bad`, { nonsense: true }); expect(await listUnfinished({ store, now: 1e6 })).toEqual([]);
  });
  it('stops keeping pieces, and says why, when the browser has no room (the recording itself goes on)', async () => {
    const store = memoryStore(); const onProblem = vi.fn();
    const j = await open(store, { nav: nav(99.99e9, 100e9), onProblem });
    expect(await j.append(new Blob(['x'.repeat(100)]))).toBe(false);
    expect(onProblem).toHaveBeenCalledTimes(1);
    expect(onProblem.mock.calls[0][0]).toMatchObject({ kind: 'low-storage' }); expect(onProblem.mock.calls[0][0].text).toMatch(/running out of storage/);
    await j.append(new Blob(['y'])); expect(onProblem).toHaveBeenCalledTimes(1); // told once
    expect(j.problem.kind).toBe('low-storage');
  });
  it('reports a write that the browser refuses (quota) and a write that fails for another reason', async () => {
    for (const [err, kind] of [[Object.assign(new Error('full'), { name: 'QuotaExceededError' }), 'low-storage'], [new Error('weird'), 'write-failed']]) {
      const store = memoryStore(); const onProblem = vi.fn();
      const j = await open(store, { onProblem });
      store.set = async (k) => { if (String(k).includes(':chunk:')) throw err; };
      expect(await j.append(new Blob(['a']))).toBe(false);
      expect(onProblem.mock.calls[0][0].kind).toBe(kind);
    }
  });
  it('reports at once when the record cannot even be created', async () => {
    const onProblem = vi.fn(); const store = memoryStore(); store.set = async () => { throw new Error('IndexedDB unavailable'); };
    const j = await open(store, { onProblem });
    expect(onProblem).toHaveBeenCalledWith(expect.objectContaining({ kind: 'write-failed' }));
    expect(await j.append(new Blob(['a']))).toBe(false);
  });
  it('listing never throws when IndexedDB is unavailable, and discard reports failure instead of throwing', async () => {
    const broken = { get: async () => { throw new Error('x'); }, set: async () => { throw new Error('x'); }, del: async () => { throw new Error('x'); }, keys: async () => { throw new Error('x'); } };
    expect(await listUnfinished({ store: broken })).toEqual([]);
    expect(await discardJournal('webcam1', { store: broken, chunks: 2 })).toBe(false);
  });
});

// One lock per name, exclusive, ifAvailable supported (the parts of Web Locks the claim uses).
const fakeLocks = () => {
  const held = new Set();
  return { request(name, opts, cb) {
    if (held.has(name)) return Promise.resolve(cb(null));
    held.add(name);
    return Promise.resolve(cb({ name })).finally(() => held.delete(name));
  } };
};

describe('two windows cannot recover or delete the same take (Videos-page buttons use withRecoveryClaim)', () => {
  it('the second window is told it is busy while the first acts, and the take is only acted on once', async () => {
    const store = memoryStore(); const j = await open(store); await j.append(new Blob(['abc']));
    const [g] = await listUnfinished({ store, now: 1e6 });
    const locks = fakeLocks(); const seen = [];
    let finish; const gate = new Promise((r) => { finish = r; });
    const first = withRecoveryClaim(g, async () => { seen.push('first'); await gate; await discardGroup(g, { store }); return 'recovered'; }, { store, locks });
    await new Promise((r) => setTimeout(r, 5));
    const second = await withRecoveryClaim(g, async () => { seen.push('second'); }, { store, locks });
    expect(second).toEqual({ status: 'busy' });
    finish();
    expect(await first).toEqual({ status: 'done', value: 'recovered' });
    expect(seen).toEqual(['first']);
  });
  it('a window that listed the take earlier does not act on it after another window already recovered it', async () => {
    const store = memoryStore(); const j = await open(store); await j.append(new Blob(['abc']));
    const [g] = await listUnfinished({ store, now: 1e6 });
    await discardGroup(g, { store }); // the other window finished
    const ran = vi.fn();
    expect(await withRecoveryClaim(g, ran, { store, locks: fakeLocks() })).toEqual({ status: 'gone' });
    expect(ran).not.toHaveBeenCalled();
  });
  it('releases the claim when the action throws, so Recover can be tried again', async () => {
    const store = memoryStore(); const j = await open(store); await j.append(new Blob(['abc']));
    const [g] = await listUnfinished({ store, now: 1e6 });
    const locks = fakeLocks();
    await expect(withRecoveryClaim(g, async () => { throw new Error('save failed'); }, { store, locks })).rejects.toThrow('save failed');
    expect(await withRecoveryClaim(g, async () => 'ok', { store, locks })).toEqual({ status: 'done', value: 'ok' });
  });
  it('without Web Locks every window is allowed (the guarantee needs Web Locks)', async () => {
    const store = memoryStore(); const j = await open(store); await j.append(new Blob(['abc']));
    const [g] = await listUnfinished({ store, now: 1e6 });
    expect(await withRecoveryClaim(g, async () => 1, { store, locks: undefined })).toEqual({ status: 'done', value: 1 });
  });
});

describe('a Screen + Camera take is recovered as the combined recording', () => {
  const both = async (store, { camPieces = ['cam1-', 'cam2'], scrPieces = ['scr1-', 'scr2'] } = {}) => {
    const w = await openJournal({ id: 'webcam1000', prefix: 'webcam', mimeType: 'video/webm', startedAt: 1000, store, nav: roomy, now: () => 4000 });
    const d = await openJournal({ id: 'display1000', prefix: 'display', mimeType: 'video/webm', startedAt: 1000, store, nav: roomy, now: () => 4000 });
    for (const x of camPieces) await w.append(new Blob([x]));
    for (const x of scrPieces) await d.append(new Blob([x]));
    return (await listUnfinished({ store, now: 1e6 }))[0];
  };
  it('is listed as one Screen + camera recording', async () => {
    const g = await both(memoryStore());
    expect(g.kind).toBe('both'); expect(g.text).toMatch(/Screen \+ camera recording/); expect(g.ids.sort()).toEqual(['display1000', 'webcam1000']);
  });
  it('composes the screen and the camera file, not just the camera', async () => {
    const store = memoryStore(); const g = await both(store);
    const seen = {};
    const r = await recoverCombined(g, { store, compose: async ({ screen, camera, seconds }) => { seen.screen = await blobText(screen); seen.camera = await blobText(camera); seen.seconds = seconds; return { blob: new Blob(['combined']) }; } });
    expect(r.combined).toBe(true); expect(await blobText(r.blob)).toBe('combined');
    expect(seen).toEqual({ screen: 'scr1-scr2', camera: 'cam1-cam2', seconds: 3 });
  });
  it('says the combined recording has sound when the camera file does (the composed file carries the camera sound)', async () => {
    const store = memoryStore();
    const w = await openJournal({ id: 'webcam2000', prefix: 'webcam', mimeType: 'video/webm;codecs=vp8,opus', startedAt: 2000, store, nav: roomy, now: () => 5000 });
    const d = await openJournal({ id: 'display2000', prefix: 'display', mimeType: 'video/webm;codecs=vp8', startedAt: 2000, store, nav: roomy, now: () => 5000 });
    await w.append(new Blob(['c'])); await d.append(new Blob(['s']));
    const g = (await listUnfinished({ store, now: 1e6 }))[0];
    const r = await recoverCombined(g, { store, compose: async () => ({ blob: new Blob(['x'], { type: 'video/mp4' }) }) });
    expect(r.combined).toBe(true); expect(r.hasAudio).toBe(true);
  });
  it('falls back to the camera file, with a note, when composing fails or a file is incomplete', async () => {
    const store = memoryStore(); const g = await both(store);
    const failed = await recoverCombined(g, { store, compose: async () => { throw new Error('renderer missing'); } });
    expect(failed.combined).toBe(false); expect(await blobText(failed.blob)).toBe('cam1-cam2'); expect(failed.note).toMatch(/renderer missing/);
    store.m.delete(`${NS}:chunk:display1000:1`); // a piece of the screen file is gone
    const g2 = (await listUnfinished({ store, now: 1e6 }))[0];
    const compose = vi.fn();
    const cut = await recoverCombined(g2, { store, compose });
    expect(compose).not.toHaveBeenCalled(); expect(cut.combined).toBe(false); expect(cut.note).toMatch(/could not be read/);
  });
  it('a camera-only take is unchanged', async () => {
    const store = memoryStore(); const j = await open(store); await j.append(new Blob(['one']));
    const [g] = await listUnfinished({ store, now: 1e6 });
    expect(g.kind).toBe('camera');
    const r = await recoverCombined(g, { store, compose: vi.fn() });
    expect(r.combined).toBe(false); expect(await blobText(r.blob)).toBe('one');
  });
});
