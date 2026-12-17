import { describe, it, expect } from 'vitest';
import { downloadTracker, interruptedDownloads, forgetDownload, modelBytes, checkRoomForModel, describeDownloadError } from '../modelRecovery.js';

const BASE = 'onnx-community/whisper-base_timestamped';
const SMALL = 'onnx-community/whisper-small_timestamped';
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), size: () => m.size }; };
const dl = (p) => ({ stage: 'download', progress: p });

describe('model download recovery', () => {
  it('a download that finishes leaves no trace', () => {
    const s = memory(); const t = downloadTracker(BASE, { storage: s });
    t.onProgress(dl(0.2)); expect(s.size()).toBe(1); expect(t.downloading).toBe(true);
    t.onProgress({ stage: 'transcribe', progress: 0 });
    expect(s.size()).toBe(0); expect(t.downloading).toBe(false);
    expect(interruptedDownloads({ storage: s })).toEqual([]);
  });
  it('a model that was already stored (no download stage) never shows as interrupted, even when cancelled later', () => {
    const s = memory(); const t = downloadTracker(BASE, { storage: s });
    t.onProgress({ stage: 'transcribe', progress: 0 });
    t.stop(Object.assign(new Error('x'), { name: 'AbortError' }));
    expect(s.size()).toBe(0); expect(interruptedDownloads({ storage: s })).toEqual([]);
  });
  it('a cancelled or failed download is remembered with its reason and the files already stored', () => {
    const s = memory();
    const a = downloadTracker(BASE, { storage: s, now: () => 5 }); a.onProgress(dl(0.4)); a.stop(Object.assign(new Error('Transcription cancelled'), { name: 'AbortError' }));
    const b = downloadTracker(SMALL, { storage: s, now: () => 6 }); b.onProgress(dl(0.1)); b.stop(new Error('Failed to fetch'));
    const list = interruptedDownloads({ storage: s, files: { [BASE]: 3 } });
    const base = list.find((x) => x.id === BASE); const small = list.find((x) => x.id === SMALL);
    expect(base).toMatchObject({ reason: 'cancelled', files: 3 }); expect(base.text).toMatch(/was cancelled/); expect(base.text).toMatch(/3 files already stored are kept/);
    expect(small.reason).toBe('failed'); expect(small.text).toMatch(/failed before it finished/);
  });
  it('a marker left by a closed page counts as interrupted, but not one from a download running in this page', () => {
    const s = memory(); s.setItem(`outreach-model-download:${BASE}`, JSON.stringify({ state: 'downloading', startedAt: 9 }));
    expect(interruptedDownloads({ storage: s })[0]).toMatchObject({ id: BASE, reason: 'interrupted' });
    const t = downloadTracker(BASE, { storage: s }); t.onProgress(dl(0.5));
    expect(interruptedDownloads({ storage: s })).toEqual([]); // running right now
    t.finish(); expect(interruptedDownloads({ storage: s })).toEqual([]);
  });
  it('start over forgets the marker, and a corrupt marker or unreadable storage is ignored', () => {
    const s = memory(); const t = downloadTracker(BASE, { storage: s }); t.onProgress(dl(0.1)); t.stop(new Error('x'));
    forgetDownload(BASE, { storage: s }); expect(s.size()).toBe(0);
    s.setItem(`outreach-model-download:${BASE}`, '{not json'); expect(interruptedDownloads({ storage: s })).toEqual([]);
    const blocked = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } };
    const t2 = downloadTracker(BASE, { storage: blocked }); expect(() => { t2.onProgress(dl(0.1)); t2.stop(new Error('x')); }).not.toThrow();
    expect(interruptedDownloads({ storage: blocked })).toEqual([]);
    expect(interruptedDownloads({ storage: null })).toEqual([]);
  });
  it('reads the model size from its label and refuses a download that will not fit', async () => {
    expect(modelBytes(BASE)).toBe(80e6); expect(modelBytes(SMALL)).toBe(250e6); expect(modelBytes('unknown')).toBe(150e6);
    const tight = { storage: { estimate: async () => ({ usage: 900e6, quota: 1000e6 }) } };
    const no = await checkRoomForModel(SMALL, { nav: tight });
    expect(no.ok).toBe(false); expect(no.text).toMatch(/not enough storage left to download this speech model/);
    expect((await checkRoomForModel(BASE, { nav: { storage: { estimate: async () => ({ usage: 0, quota: 1e9 }) } } })).ok).toBe(true);
    expect((await checkRoomForModel(BASE, { nav: {} })).ok).toBe(true);
  });
  it('explains download errors in plain words', () => {
    expect(describeDownloadError(Object.assign(new Error('x'), { name: 'QuotaExceededError' }))).toMatch(/out of storage/);
    expect(describeDownloadError(new Error('x'), { online: false })).toMatch(/offline/);
    expect(describeDownloadError(new Error('TypeError: Failed to fetch'), { online: true })).toMatch(/connection dropped/);
    expect(describeDownloadError(new Error('Model file corrupt'), { online: true })).toBe('Model file corrupt');
    expect(describeDownloadError(new Error(''), { online: true })).toMatch(/could not be downloaded/);
  });
  it('a stopped download stays stopped: it is not downloading any more, and later progress does not erase the marker', () => {
    const m = new Map(); const storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
    const t = downloadTracker('tiny', { storage });
    t.onProgress({ stage: 'download' });
    expect(t.downloading).toBe(true);
    t.stop(Object.assign(new Error('x'), { name: 'AbortError' }));
    expect(t.downloading).toBe(false);
    t.onProgress({ stage: 'transcribe' }); // a late message from the worker
    expect(JSON.parse(m.get([...m.keys()][0])).state).toBe('stopped');
  });
});
