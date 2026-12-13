import { describe, expect, it, vi } from 'vitest';
import { generateHeadSpeech, nativeTimingFromHead } from '../headSpeech.js';
import { nativeTimingFor } from '../speechNativeTiming.js';
import { buildTtsTiming } from '../speechTiming.js';
import { PROVIDER_SETTINGS, SPEECH_PROVIDERS } from '../smartSpeech.js';

const T = { words: ['Hi ', 'Sarah, ', 'welcome.'], wtimes: [440, 692, 1313], wdurations: [272, 641, 900], phonemes: ['h', 'a'], visemes: ['I', 'SS'], vtimes: [440, 472], vdurations: [52, 110] };
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const fakeRun = vi.fn(async () => ({ wav: new Blob([new Uint8Array(10)], { type: 'audio/wav' }), duration: 2.4, timing: T }));
if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:x';

describe('HeadTTS provider', () => {
  it('is a free provider with American English voices and no key', () => {
    expect(SPEECH_PROVIDERS.some(([id]) => id === 'head')).toBe(true);
    expect(PROVIDER_SETTINGS.head.voices.length).toBe(20);
    expect(PROVIDER_SETTINGS.head.voices.every(([id]) => /^a[fm]_/.test(id))).toBe(true);
  });
  it('converts milliseconds to seconds and labels the timing native and verified', () => {
    const t = nativeTimingFromHead(T, 2.4);
    expect(t.source).toBe('native'); expect(t.verified).toBe(true);
    expect(t.words[1]).toEqual({ word: 'Sarah,', startSec: 0.692, endSec: 1.333 });
    expect(t.visemes[0].viseme).toBe('I'); expect(t.speechStartSec).toBe(0.44);
  });
  it('asks before downloading, and stops when the person says no', async () => {
    const run = vi.fn();
    await expect(generateHeadSpeech({ text: 'Hi' }, { storage: store(), confirmDownload: async ({ sizeMB }) => { expect(sizeMB).toBe(92); return false; }, run })).rejects.toThrow(/not downloaded/);
    expect(run).not.toHaveBeenCalled();
  });
  it('remembers consent, generates, and keeps the native timing for the audio URL', async () => {
    const storage = store(); const confirmDownload = vi.fn(async () => true);
    const url = await generateHeadSpeech({ text: 'Hi Sarah, welcome.', voice: 'af_heart', speed: 1 }, { storage, confirmDownload, run: fakeRun });
    expect(fakeRun).toHaveBeenCalledWith(expect.objectContaining({ voice: 'af_heart' }), expect.anything());
    expect(nativeTimingFor(url).source).toBe('native');
    await generateHeadSpeech({ text: 'again' }, { storage, confirmDownload, run: fakeRun });
    expect(confirmDownload).toHaveBeenCalledTimes(1);
  });
  it('clip timing is the native timing and needs no decoding or recogniser', async () => {
    const url = await generateHeadSpeech({ text: 'Hi Sarah, welcome.' }, { storage: store(), confirmDownload: async () => true, run: fakeRun });
    const decodeAudio = vi.fn();
    const timing = await buildTtsTiming({ url, script: 'Hi Sarah, welcome.', decodeAudio });
    expect(decodeAudio).not.toHaveBeenCalled();
    expect(timing.source).toBe('native'); expect(timing.verified).toBe(true);
    expect(timing.captions.length).toBeGreaterThan(0);
  });
  it('honours cancellation before any work', async () => {
    const c = new AbortController(); c.abort();
    await expect(generateHeadSpeech({ text: 'x' }, { signal: c.signal, run: fakeRun })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
