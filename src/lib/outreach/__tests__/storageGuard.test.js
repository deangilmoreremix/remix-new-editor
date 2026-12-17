import { describe, it, expect } from 'vitest';
import { freeSpace, checkRoom, checkBeforeRecording, isQuotaError, sizeText, MIN_START_BYTES, WARN_START_BYTES } from '../storageGuard.js';

const nav = (usage, quota) => ({ storage: { estimate: async () => ({ usage, quota }) } });
const MB = 1e6;

describe('storage guard', () => {
  it('reads free space from the browser estimate', async () => {
    expect(await freeSpace({ nav: nav(200 * MB, 1000 * MB) })).toEqual({ known: true, free: 800 * MB, usage: 200 * MB, quota: 1000 * MB });
  });
  it('treats a missing, throwing or nonsense estimate as unknown and never blocks on it', async () => {
    for (const n of [undefined, {}, { storage: {} }, { storage: { estimate: async () => { throw new Error('x'); } } }, nav(NaN, 5), nav(5, 0), nav(-1, 10)]) {
      expect((await freeSpace({ nav: n })).known).toBe(false);
      expect((await checkRoom({ needBytes: 1e12, nav: n })).ok).toBe(true);
    }
  });
  it('says no, in words, when there is not enough room', async () => {
    const r = await checkRoom({ needBytes: 300 * MB, nav: nav(900 * MB, 1000 * MB) });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/100 MB of storage left/);
    expect(r.text).toMatch(/300 MB/);
  });
  it('counts a reserve on top of what is needed, and allows an exact fit', async () => {
    expect((await checkRoom({ needBytes: 100 * MB, reserve: 50 * MB, nav: nav(0, 140 * MB) })).ok).toBe(false);
    expect((await checkRoom({ needBytes: 100 * MB, reserve: 50 * MB, nav: nav(0, 150 * MB) })).ok).toBe(true);
  });
  it('blocks a recording only when almost nothing is left, and warns when it is low', async () => {
    const blocked = await checkBeforeRecording({ nav: nav(1000 * MB - (MIN_START_BYTES - 1), 1000 * MB) });
    expect(blocked.allow).toBe(false); expect(blocked.text).toMatch(/not started/);
    const low = await checkBeforeRecording({ nav: nav(1000 * MB - (WARN_START_BYTES - 1), 1000 * MB) });
    expect(low.allow).toBe(true); expect(low.warn).toMatch(/getting low/);
    expect(await checkBeforeRecording({ nav: nav(0, 10e9) })).toEqual({ allow: true, warn: '', text: '' });
    expect((await checkBeforeRecording({ nav: undefined })).allow).toBe(true);
  });
  it('recognises quota errors', () => {
    expect(isQuotaError(Object.assign(new Error('x'), { name: 'QuotaExceededError' }))).toBe(true);
    expect(isQuotaError({ code: 22 })).toBe(true);
    expect(isQuotaError(new Error('The disk is full: no space left'))).toBe(true);
    expect(isQuotaError(new Error('network'))).toBe(false);
    expect(isQuotaError(null)).toBe(false);
  });
  it('writes sizes plainly', () => { expect(sizeText(1.5e9)).toBe('1.5 GB'); expect(sizeText(12 * MB)).toBe('12 MB'); expect(sizeText(10)).toBe('1 MB'); });
});
