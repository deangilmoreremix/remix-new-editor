import { describe, expect, it, vi } from 'vitest';
import { SHERPA_MODELS, SHERPA_RUNTIME, sherpaModel } from '../sherpaModels.js';
import { detectSpeechSegments, resampleTo16k, sherpaTranscriberIfReady, sherpaWordTranscriber, transcribeOnDevice, wordsFromSegments, SHERPA_WORD_TIME_LANGUAGES } from '../sherpaSpeech.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const tone = (sec, sr) => new Float32Array(sec * sr).fill(0.1);
const sense = { segments: [{ start: 1, end: 3, text: 'Hello big world', lang: 'en', tokens: [{ t: 'Hello', at: 1 }, { t: ' big', at: 1.5 }, { t: ' wor', at: 2 }, { t: 'ld', at: 2.2 }] }, { start: 4, end: 5, text: '欢迎光临', lang: 'zh', tokens: [{ t: '欢', at: 4 }, { t: '迎', at: 4.2 }, { t: '光', at: 4.5 }, { t: '临', at: 4.7 }] }], ms: 5 };

describe('sherpa model catalogue', () => {
  it('lists pinned, sized, licensed models served from Hugging Face', () => {
    expect(SHERPA_MODELS.map((m) => m.id)).toEqual(['whisper-tiny', 'whisper-base', 'sensevoice']);
    for (const m of SHERPA_MODELS) {
      expect(m.sizeMB).toBeGreaterThan(50);
      expect(m.license).toMatch(/\w/);
      for (const f of m.files) expect(f.url).toMatch(/^https:\/\/huggingface\.co\/csukuangfj\/[^/]+\/resolve\/[0-9a-f]{40}\//); // pinned revision, never "main"
      expect(Math.round(m.totalBytes / 1e6)).toBe(m.sizeMB);
    }
    expect(sherpaModel('sensevoice').tokenTimes).toBe(true);
    expect(SHERPA_WORD_TIME_LANGUAGES).toEqual(['zh', 'yue', 'en', 'ja', 'ko']);
    expect(SHERPA_RUNTIME.base).toBe('vendor/sherpa/');
  });
});

describe('resampleTo16k', () => {
  it('keeps 16 kHz, averages down from 48 kHz and interpolates up from 8 kHz', () => {
    expect(resampleTo16k(tone(1, 16000), 16000).length).toBe(16000);
    const down = resampleTo16k(tone(1, 48000), 48000);
    expect(down.length).toBe(16000);
    expect(down[100]).toBeCloseTo(0.1, 5);
    expect(resampleTo16k(tone(1, 8000), 8000).length).toBe(16000);
    expect(resampleTo16k(new Float32Array(0), 48000).length).toBe(0);
  });
});

describe('transcribeOnDevice', () => {
  it('asks once per model with its size and licence, remembers the yes, and sends 16 kHz audio', async () => {
    const storage = store(); const confirmDownload = vi.fn(async () => true);
    const run = vi.fn(async () => sense);
    const r = await transcribeOnDevice({ samples: tone(1, 48000), sampleRate: 48000, model: 'sensevoice', language: 'zh' }, { storage, confirmDownload, run, base: 'http://x/vendor/sherpa/' });
    expect(r.model).toBe('sensevoice');
    expect(confirmDownload).toHaveBeenCalledWith(expect.objectContaining({ sizeMB: 240, model: 'sensevoice', license: expect.stringContaining('FunASR') }));
    const [task, input] = run.mock.calls[0];
    expect(task).toBe('asr');
    expect(input.samples.length).toBe(16000);
    expect(input.model.id).toBe('sensevoice');
    expect(input.language).toBe('zh');
    await transcribeOnDevice({ samples: tone(1, 16000), sampleRate: 16000, model: 'sensevoice' }, { storage, confirmDownload, run });
    expect(confirmDownload).toHaveBeenCalledTimes(1);
    await transcribeOnDevice({ samples: tone(1, 16000), sampleRate: 16000, model: 'whisper-tiny' }, { storage, confirmDownload, run });
    expect(confirmDownload).toHaveBeenCalledTimes(2);
  });
  it('stops and runs nothing when the person declines, when cancelled, or for an unknown model', async () => {
    const run = vi.fn();
    await expect(transcribeOnDevice({ samples: tone(1, 16000), sampleRate: 16000, model: 'whisper-base' }, { storage: store(), confirmDownload: async () => false, run })).rejects.toThrow(/not downloaded/);
    const c = new AbortController(); c.abort();
    await expect(transcribeOnDevice({ samples: tone(1, 16000), sampleRate: 16000 }, { signal: c.signal, run })).rejects.toMatchObject({ name: 'AbortError' });
    await expect(transcribeOnDevice({ samples: tone(1, 16000), sampleRate: 16000, model: 'nope' }, { run })).rejects.toThrow(/Unknown/);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('detectSpeechSegments', () => {
  it('needs no model download and returns the worker segments', async () => {
    const run = vi.fn(async () => ({ segments: [{ start: 0.3, end: 2 }], ms: 9 }));
    const r = await detectSpeechSegments({ samples: tone(2, 16000), sampleRate: 16000 }, { run, base: 'b/' });
    expect(r.segments).toEqual([{ start: 0.3, end: 2 }]);
    expect(run.mock.calls[0][0]).toBe('vad');
  });
});

describe('words from token times', () => {
  it('groups subword tokens into words (English) and characters into dictionary words (Chinese)', () => {
    const en = wordsFromSegments([sense.segments[0]], 'en');
    expect(en.map((w) => w.word)).toEqual(['Hello', 'big', 'world']);
    expect(en[2]).toMatchObject({ startSec: 2 });
    expect(en[2].endSec).toBeLessThanOrEqual(3);
    const zh = wordsFromSegments([sense.segments[1]], 'zh');
    expect(zh.map((w) => w.word).join('')).toBe('欢迎光临');
    expect(zh[0].startSec).toBe(4);
    for (const w of [...en, ...zh]) expect(w.endSec).toBeGreaterThanOrEqual(w.startSec);
  });
  it('falls back to the whole segment when a model has no token times', () => {
    expect(wordsFromSegments([{ start: 1, end: 2, text: 'hi there' }])).toEqual([{ word: 'hi there', startSec: 1, endSec: 2 }]);
  });
});

describe('sherpa transcribers', () => {
  it('sherpaWordTranscriber returns WordTiming[] and refuses languages SenseVoice does not speak', async () => {
    const run = vi.fn(async () => sense);
    const t = sherpaWordTranscriber({ run, storage: store(), confirmDownload: async () => true });
    const words = await t(tone(1, 16000), 16000, 'en-US');
    expect(words[0]).toMatchObject({ word: 'Hello', startSec: 1 });
    await expect(t(tone(1, 16000), 16000, 'es')).rejects.toThrow(/No word times/);
  });
  it('sherpaTranscriberIfReady is only there after the person agreed to SenseVoice, and for its languages', () => {
    const storage = store();
    expect(sherpaTranscriberIfReady('zh', { storage })).toBeUndefined();
    storage.setItem('remix.sherpa.ok:sensevoice', '1');
    expect(typeof sherpaTranscriberIfReady('zh', { storage })).toBe('function');
    expect(sherpaTranscriberIfReady('es', { storage })).toBeUndefined();
  });
});
