import { describe, it, expect } from 'vitest';
import { ctcViterbi, forcedAlign, tokenizeScript, editWordTiming, compareWordTimings, ctcModelFor, CTC_MODELS, logSoftmax, wordsFromFrames } from '../ctcAlignCore.js';
import { buildTtsTiming } from '../speechTiming.js';
import { normalizeSpeechInfo } from '../../../../features/personalization/shared/personalization/preview/audioMix';

const vocab = { '<pad>': 0, '|': 4, a: 7, b: 8, c: 9, d: 10, e: 11 };
/** logits with a sharp spike on the wanted symbol per frame (blank elsewhere) */
function logitsFor(plan, T, V = 12) {
  const l = new Float32Array(T * V).fill(-8);
  for (let t = 0; t < T; t++) l[t * V + 0] = 2; // blank by default
  for (const [t, id] of plan) { l[t * V + 0] = -8; l[t * V + id] = 6; }
  return l;
}
const tone = (sec, sr = 16000) => { const a = new Float32Array(sec * sr); for (let i = 0; i < a.length; i++) a[i] = 0.3 * Math.sin(i / 20); return { samples: a, sampleRate: sr }; };

describe('ctc forced alignment (core)', () => {
  it('turns script words into letter ids with a delimiter and flags words the model has no letters for', () => {
    const { tokens, spans } = tokenizeScript(['Ab', '2024', 'cd'], vocab);
    expect(tokens).toEqual([7, 8, 4, 9, 10]);
    expect(spans[1].unsupported).toBe(true);
    expect(spans[2]).toMatchObject({ from: 3, to: 5 });
  });
  it('finds the single best path and reads each word\'s start, end and confidence from it', () => {
    // frames (20 ms): a at 2, b at 3, | at 6, c at 9, d at 11
    const T = 16, V = 12;
    const lp = logSoftmax(logitsFor([[2, 7], [3, 8], [6, 4], [9, 9], [11, 10]], T, V), T, V);
    const { tokens, spans } = tokenizeScript(['ab', 'cd'], vocab);
    const r = ctcViterbi(lp, T, V, tokens, 0);
    const words = wordsFromFrames(['ab', 'cd'], spans, r.frames, 0.02, T * 0.02);
    expect(words[0].startSec).toBeCloseTo(0.04, 2);
    expect(words[0].endSec).toBeCloseTo(0.08, 2);
    expect(words[1].startSec).toBeCloseTo(0.18, 2);
    expect(words[1].endSec).toBeCloseTo(0.24, 2);
    expect(words[0].confidence).toBeGreaterThan(0.9);
  });
  it('a repeated letter needs a blank frame between its two copies, and a too-short audio returns null instead of a guess', () => {
    const V = 12; const lp = logSoftmax(logitsFor([], 2, V), 2, V);
    expect(ctcViterbi(lp, 2, V, [7, 7], 0)).toBeNull();
  });
  it('forcedAlign reports unsupported words as interpolated (not measured) and lowers the mean confidence for a script the audio does not say', async () => {
    const T = 50; const V = 12; const plan = [[4, 7], [6, 8], [12, 4], [20, 9], [22, 10]];
    const run = async () => ({ logits: logitsFor(plan, T, V), T, V });
    const a = tone(1);
    const ok = await forcedAlign({ script: 'ab cd', language: 'en', samples: a.samples, sampleRate: 16000, vocab, runModel: run });
    expect(ok.source).toBe('forced');
    expect(ok.words.every((w) => w.aligned)).toBe(true);
    expect(ok.confidence).toBeGreaterThan(0.8);
    const num = await forcedAlign({ script: 'ab 2024 cd', language: 'en', samples: a.samples, sampleRate: 16000, vocab, runModel: run });
    expect(num.words[1]).toMatchObject({ word: '2024', aligned: false, confidence: 0 });
    expect(num.words[1].startSec).toBeGreaterThanOrEqual(num.words[0].endSec - 1e-6);
    expect(num.words[1].endSec).toBeLessThanOrEqual(num.words[2].startSec + 1e-6);
    expect(num.notes.join(' ')).toMatch(/interpolated, not measured/);
    const wrong = await forcedAlign({ script: 'ed be', language: 'en', samples: a.samples, sampleRate: 16000, vocab, runModel: run });
    expect(wrong.confidence).toBeLessThan(ok.confidence);
  });
  it('refuses audio longer than the limit and an empty script without inventing times', async () => {
    const long = { samples: new Float32Array(16000 * 100), sampleRate: 16000 };
    const r = await forcedAlign({ script: 'ab', samples: long.samples, sampleRate: 16000, vocab, runModel: async () => { throw new Error('should not run'); } });
    expect(r.source).toBe('estimated'); expect(r.words).toEqual([]);
    expect((await forcedAlign({ script: '  ', samples: new Float32Array(100), sampleRate: 16000, vocab, runModel: async () => ({}) })).words).toEqual([]);
  });
  it('only languages with a checkpoint are offered, every checkpoint is pinned and permissively licensed', () => {
    expect(ctcModelFor('es-MX')?.id).toMatch(/spanish/);
    expect(ctcModelFor('ja')).toBeNull();
    for (const m of Object.values(CTC_MODELS)) {
      expect(m.revision).toMatch(/^[0-9a-f]{40}$/); expect(m.sha256).toMatch(/^[0-9a-f]{64}$/); expect(m.license).toMatch(/^Apache-2\.0/); expect(m.license).not.toMatch(/NC/);
    }
  });
});

describe('forced timing in buildTtsTiming', () => {
  const words = [['Hello', 0.3, 0.7, 0.95], ['Dana', 0.8, 1.2, 0.9]].map(([word, startSec, endSec, confidence]) => ({ word, startSec, endSec, confidence, aligned: true }));
  const runner = async (task, input) => { expect(task).toBe('align'); expect(input.language).toBe('en'); return { source: 'forced', words, confidence: 0.925, aligned: 2, total: 2, notes: [], model: 'm', ms: 5 }; };
  it('labels the result forced, verified, with a confidence per word, when the person agrees to the download', async () => {
    const asked = [];
    const t = await buildTtsTiming({ url: 'x', script: 'Hello Dana', decodeAudio: async () => tone(2), forced: true, forcedCached: false, forcedRunner: runner, confirmDownload: async (i) => { asked.push(i); return true; } });
    expect(asked[0]).toMatchObject({ sizeMB: CTC_MODELS.en.sizeMB });
    expect(t).toMatchObject({ source: 'forced', verified: true, aligner: 'ctc-wav2vec2', confidence: 0.93 });
    expect(t.words.map((w) => w.confidence)).toEqual([0.95, 0.9]);
  });
  it('does not download when declined, and then falls back to an estimate that is never verified', async () => {
    const issues = [];
    const t = await buildTtsTiming({ url: 'x', script: 'Hello Dana', decodeAudio: async () => tone(2), forced: true, forcedCached: false, forcedRunner: async () => { throw new Error('must not run'); }, confirmDownload: async () => false, onIssue: (m) => issues.push(m) });
    expect(t.source).toBe('estimated'); expect(t.verified).toBe(false);
    expect(issues.join(' ')).toMatch(/not run/);
  });
  it('a language without a model is untouched', async () => {
    const t = await buildTtsTiming({ url: 'x', script: 'こんにちは', language: 'ja', decodeAudio: async () => tone(2), forced: true, forcedRunner: runner });
    expect(t.source).toBe('estimated');
  });
  it('an audio that does not match the script is not shown as verified', async () => {
    const issues = [];
    const t = await buildTtsTiming({ url: 'x', script: 'Hello Dana', decodeAudio: async () => tone(2), forced: true, forcedCached: true, onIssue: (m) => issues.push(m),
      forcedRunner: async () => ({ source: 'forced', words: words.map((w) => ({ ...w, confidence: 0.1 })), confidence: 0.1, aligned: 2, total: 2, notes: [], model: 'm', ms: 1 }) });
    expect(t.source).toBe('forced'); expect(t.verified).toBe(false);
  });
});

describe('hand edits persist and never fake verification', () => {
  const base = { source: 'forced', verified: true, confidence: 0.9, words: [{ word: 'a', startSec: 0.1, endSec: 0.3, confidence: 0.9 }, { word: 'b', startSec: 0.4, endSec: 0.6, confidence: 0.8 }], captions: [{ text: 'a b', startSec: 0.1, endSec: 0.6 }] };
  it('keeps the source label, marks the word and recomputes its caption', () => {
    const t = editWordTiming(base, 1, { startSec: 0.45, endSec: 0.8 });
    expect(t.source).toBe('forced'); expect(t.edited).toBe(1);
    expect(t.words[1]).toMatchObject({ startSec: 0.45, endSec: 0.8, edited: true });
    expect(t.captions[0].endSec).toBe(0.8);
    expect(base.words[1].startSec).toBe(0.4); // the original is not mutated
  });
  it('survives the saved-track normaliser (confidence, edited), and an estimated timing stays unverified even when edited', () => {
    const t = editWordTiming(base, 0, { startSec: 0.15 });
    const saved = normalizeSpeechInfo({ language: 'en', script: 'a b', source: t.source, verified: true, confidence: t.confidence, words: t.words });
    expect(saved.source).toBe('forced'); expect(saved.edited).toBe(1); expect(saved.words[0]).toMatchObject({ startSec: 0.15, edited: true, confidence: 0.9 });
    const est = editWordTiming({ ...base, source: 'estimated', verified: false }, 0, { startSec: 0.15 });
    expect(normalizeSpeechInfo({ language: 'en', script: 'a', source: est.source, verified: true, confidence: 0.4, words: est.words }).verified).toBe(false);
  });
  it('compares two timings of the same words', () => {
    const a = [{ word: 'x', startSec: 1, endSec: 2 }, { word: 'y', startSec: 3, endSec: 4 }];
    const b = [{ word: 'x', startSec: 1.2, endSec: 2.1 }, { word: 'y', startSec: 3.4, endSec: 4.3 }];
    expect(compareWordTimings(a, b).start).toMatchObject({ mean: 0.3, max: 0.4 });
  });
});
