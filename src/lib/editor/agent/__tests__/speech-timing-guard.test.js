import { describe, it, expect } from 'vitest';
import { stampTiming, usableTiming, ttsTimingKey, sanitizeWordTimes, validateCues } from '../speechTimingGuard.js';
import { shiftTiming, scaleTiming } from '../speechFit.js';
import { buildTtsTiming } from '../speechTiming.js';
import { rememberNativeTiming, nativeTimingFor } from '../speechNativeTiming.js';
import { nativeTimingFromHead } from '../headSpeech.js';

const head = { words: ['Hello', 'Sarah'], wtimes: [200, 700], wdurations: [400, 500], visemes: ['aa', 'E'], vtimes: [200, 700], vdurations: [100, 100], phonemes: ['h', 's'] };
const tts = (text, extra = {}) => ({ provider: 'headtts', voice: 'af_bella', language: 'en', speed: 1, text, fallback: '', personalized: false, ...extra });

describe('timing is tied to the audio it was made for', () => {
  it('a stamped timing is usable by the same narration and not after the text, voice or language changes', () => {
    const t = stampTiming(nativeTimingFromHead(head, 1.5), tts('Hello Sarah'), 1.5);
    expect(usableTiming({ ...tts('Hello Sarah'), timing: t }, 1.5)).toBe(t);
    expect(usableTiming({ ...tts('Hello Dana'), timing: t }, 1.5)).toBeNull();
    expect(usableTiming({ ...tts('Hello Sarah', { voice: 'am_adam' }), timing: t }, 1.5)).toBeNull();
    expect(usableTiming({ ...tts('Hello Sarah', { language: 'es' }), timing: t }, 1.5)).toBeNull();
    expect(ttsTimingKey(tts('a'))).not.toBe(ttsTimingKey(tts('b')));
  });
  it('saved timing from before stamps existed is kept, unless it runs past the audio it is on', () => {
    const old = { source: 'native', words: [{ word: 'a', startSec: 0, endSec: 1 }], speechEndSec: 1 };
    expect(usableTiming({ timing: old }, 5)).toBe(old);
    expect(usableTiming({ timing: { ...old, speechEndSec: 9 } }, 5)).toBeNull();
  });
  it('stamping never changes native timing: source, words, visemes stay as the voice made them', () => {
    const n = nativeTimingFromHead(head, 1.5);
    const s = stampTiming(n, tts('Hello Sarah'), 1.5);
    expect(s).toMatchObject({ source: 'native', verified: true, words: n.words, visemes: n.visemes });
  });
  it('native timing of one audio file is never given to another file', async () => {
    rememberNativeTiming('blob:old', nativeTimingFromHead(head, 1.5));
    expect(nativeTimingFor('blob:new')).toBeNull();
    const tone = { samples: new Float32Array(16000 * 3).fill(0.2), sampleRate: 16000 };
    const fresh = await buildTtsTiming({ url: 'blob:new', script: 'Hello Dana', decodeAudio: async () => tone });
    expect(fresh.source).not.toBe('native');
    expect(fresh.words.map((w) => w.word)).toEqual(['Hello', 'Dana']);
  });
  it('native timing is used as is even when a recogniser is also supplied (never replaced by an estimate or a transcript)', async () => {
    rememberNativeTiming('blob:native', nativeTimingFromHead(head, 1.5));
    const t = await buildTtsTiming({ url: 'blob:native', script: 'Hello Sarah', transcriber: async () => [{ word: 'x', startSec: 5, endSec: 6 }] });
    expect(t.source).toBe('native');
    expect(t.words).toEqual([{ word: 'Hello', startSec: 0.2, endSec: 0.6 }, { word: 'Sarah', startSec: 0.7, endSec: 1.2 }]);
  });
});

describe('visemes and phonemes move with the words', () => {
  const n = { ...nativeTimingFromHead(head, 1.5), captions: [] };
  it('shift', () => {
    const s = shiftTiming(n, 0.2);
    expect(s.visemes.map((v) => v.startSec)).toEqual([0, 0.5]);
    expect(s.phonemes.map((v) => v.startSec)).toEqual([0, 0.5]);
  });
  it('stretch', () => {
    const s = scaleTiming(n, 2);
    expect(s.visemes.map((v) => v.startSec)).toEqual([0.1, 0.35]);
    expect(s.visemes[0].durSec).toBe(0.05);
  });
});

describe('cue validity', () => {
  it('sanitizeWordTimes makes times drawable: inside the audio, ordered, start before end', () => {
    const out = sanitizeWordTimes([
      { word: 'a', startSec: -1, endSec: 0.4 }, { word: 'b', startSec: 0.3, endSec: 0.3 }, { word: 'c', startSec: 0.5, endSec: 0.9 },
      { word: 'd', startSec: 1.8, endSec: 3 }, { word: 'e', startSec: 4, endSec: 5 }, { word: 'f', startSec: NaN, endSec: 1 },
    ], 2);
    expect(out.map((w) => w.word)).toEqual(['a', 'b', 'c', 'd']);
    expect(validateCues(out, 2)).toEqual([]);
    expect(out[3].endSec).toBe(2);
  });
  it('validateCues names each problem', () => {
    const kinds = validateCues([{ startSec: 0, endSec: 1 }, { startSec: 0.5, endSec: 0.4 }, { startSec: 0.9, endSec: 3 }, { startSec: -1, endSec: 0 }], 2).map((i) => i.kind);
    expect(kinds).toEqual(expect.arrayContaining(['start-not-before-end', 'past-end', 'overlaps-previous', 'before-start']));
    expect(validateCues([{ startSec: 0, endSec: 1 }, { startSec: 1, endSec: 2 }], 2)).toEqual([]);
  });
});
