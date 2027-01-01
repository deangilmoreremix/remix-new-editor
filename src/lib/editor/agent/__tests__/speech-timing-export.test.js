import { describe, it, expect } from 'vitest';
import { timingMetadata, checkPhonemeViseme, mouthOpenAt, mouthCurve } from '../speechTimingExport.js';
import { nativeTimingFromHead } from '../headSpeech.js';

// the shape HeadTTS returns (milliseconds), reduced: "Hi Sarah."
const head = {
  words: ['Hi', 'Sarah.'], wtimes: [0, 300], wdurations: [250, 500],
  visemes: ['I', 'aa', 'SS', 'aa', 'RR', 'aa'], vtimes: [0, 120, 300, 380, 470, 560], vdurations: [120, 130, 80, 90, 90, 200],
  phonemes: ['h', 'a', 's', 'ɛ', 'ɹ', 'ə'],
};

describe('HeadTTS phoneme / viseme timing (ENG-029, ENG-030)', () => {
  const t = nativeTimingFromHead(head, 0.8);
  it('keeps every phoneme and viseme, in order, in seconds', () => {
    expect(t.visemes).toHaveLength(6); expect(t.phonemes).toHaveLength(6);
    expect(t.visemes[3]).toEqual({ viseme: 'aa', startSec: 0.38, durSec: 0.09 });
    expect(t.phonemes[3]).toEqual({ phoneme: 'ɛ', startSec: 0.38 });
  });
  it('passes the consistency check on a good clip and names the problem on a bad one', () => {
    expect(checkPhonemeViseme(t, 0.8)).toMatchObject({ ok: true, wordsWithViseme: 2, ordered: true });
    const swapped = { ...t, visemes: [t.visemes[1], t.visemes[0], ...t.visemes.slice(2)] };
    expect(checkPhonemeViseme(swapped, 0.8).problems.join(' ')).toMatch(/time order/);
    expect(checkPhonemeViseme({ ...t, phonemes: t.phonemes.slice(1) }, 0.8).problems.join(' ')).toMatch(/5 phonemes but 6 visemes/);
    expect(checkPhonemeViseme(t, 0.5).problems.join(' ')).toMatch(/end after the audio ends/);
  });
});

describe('timing metadata export (ENG-037)', () => {
  it('writes words, sentences, phonemes, visemes and where they came from', () => {
    const t = { ...nativeTimingFromHead(head, 0.8), aligner: 'native', captions: [{ text: 'Hi Sarah.', startSec: 0, endSec: 0.8 }] };
    const m = timingMetadata(t, { text: 'Hi Sarah.', provider: 'head', voice: 'af_bella', durationSec: 0.8 });
    expect(m).toMatchObject({ format: 'smart-speech-timing/1', source: 'native', verified: true, provider: 'head', counts: { words: 2, phonemes: 6, visemes: 6 } });
    expect(m.sentences).toEqual([{ text: 'Hi Sarah.', startSec: 0, endSec: 0.8 }]);
    expect(JSON.parse(JSON.stringify(m))).toEqual(m);
    expect(timingMetadata(null)).toBeNull();
  });
});

describe('mouth shapes from visemes (ENG-039, VIS-019)', () => {
  const v = nativeTimingFromHead(head, 0.8).visemes;
  it('is wide on an open vowel, shut between sounds and after the last one', () => {
    expect(mouthOpenAt(v, 0.15)).toBe(1);
    expect(mouthOpenAt(v, 0.31)).toBeLessThan(0.3);
    expect(mouthOpenAt(v, 5)).toBe(0);
    expect(mouthCurve(v).length).toBeGreaterThan(20);
  });
});
