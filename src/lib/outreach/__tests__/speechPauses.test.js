import { describe, it, expect, vi } from 'vitest';
import { pausesBetweenSpeech, speechSeconds, untrustedReason, detectPauses, MIN_CONFIDENCE } from '../speechPauses.js';
import { silencesToCuts } from '../editTools.js';

const span = (a, b, confidence = 0.9) => ({ startMs: a * 1000, endMs: b * 1000, confidence });

describe('pausesBetweenSpeech', () => {
  it('returns the gaps before, between and after the speech', () => {
    expect(pausesBetweenSpeech([span(2, 5), span(7, 9)], 12)).toEqual([
      { start: 0, end: 2 }, { start: 5, end: 7 }, { start: 9, end: 12 },
    ]);
  });
  it('merges overlapping and unordered speech, and ignores gaps shorter than the minimum', () => {
    expect(pausesBetweenSpeech([span(6, 8), span(1, 4), span(3, 5), span(5.1, 5.9)], 10)).toEqual([
      { start: 0, end: 1 }, { start: 8, end: 10 },
    ]);
  });
  it('is one gap for the whole video when nothing was said (callers must not trust that blindly)', () => {
    expect(pausesBetweenSpeech([], 4)).toEqual([{ start: 0, end: 4 }]);
  });
  it('clamps speech that runs past the end, and drops junk', () => {
    expect(pausesBetweenSpeech([span(1, 99), { startMs: NaN, endMs: 5 }, null, { startMs: 5000, endMs: 5000 }], 6)).toEqual([{ start: 0, end: 1 }]);
    expect(pausesBetweenSpeech([span(1, 2)], 0)).toEqual([]);
    expect(pausesBetweenSpeech([span(1, 2)], NaN)).toEqual([]);
  });
});

describe('speechSeconds', () => {
  it('counts overlapping speech once', () => {
    expect(speechSeconds([span(0, 4), span(2, 6), span(10, 11)])).toBe(7);
    expect(speechSeconds([])).toBe(0);
  });
});

describe('untrustedReason', () => {
  const good = { speechSpans: [span(1, 9)], confidence: 0.9 };
  it('trusts a confident answer with enough speech', () => expect(untrustedReason(good, 10)).toBe(''));
  it('explains each reason not to trust the model', () => {
    expect(untrustedReason(null, 10)).toMatch(/no answer/);
    expect(untrustedReason({ speechSpans: [], confidence: 0 }, 10)).toMatch(/no speech/);
    expect(untrustedReason({ speechSpans: [span(1, 9)], confidence: MIN_CONFIDENCE - 0.01 }, 10)).toMatch(/not sure/);
    expect(untrustedReason({ speechSpans: [span(1, 1.4)], confidence: 0.95 }, 10)).toMatch(/too little speech/);
    // under 5% of a long video is also too little, even if it is over a second
    expect(untrustedReason({ speechSpans: [span(1, 3)], confidence: 0.95 }, 100)).toMatch(/too little speech/);
  });
});

describe('detectPauses', () => {
  const rate = 16000;
  const pcm = (seconds) => new Float32Array(seconds * rate);
  const audio = (seconds, level = [{ start: 3, end: 4 }]) => ({
    decodeAudioAt: vi.fn(async () => pcm(seconds)),
    findSilences: vi.fn(() => level),
  });

  it('uses the voice model when it is trusted: pauses are the gaps between speech', async () => {
    const deps = { audio: audio(10), runVad: vi.fn(async () => ({ speechSpans: [span(1, 4), span(6, 9)], confidence: 0.9 })) };
    const out = await detectPauses('blob:x', { deps });
    expect(out).toEqual({ silences: [{ start: 0, end: 1 }, { start: 4, end: 6 }, { start: 9, end: 10 }], method: 'voice', note: '' });
    expect(deps.audio.findSilences).not.toHaveBeenCalled();
    // the decode is 16 kHz, what the model needs
    expect(deps.audio.decodeAudioAt).toHaveBeenCalledWith('blob:x', expect.objectContaining({ sampleRate: 16000 }));
  });

  it('finds the pauses in a noisy room that a loudness check misses', async () => {
    // loudness says there is no silence at all (hiss is above the threshold); the voice model hears a long pause
    const deps = { audio: audio(10, []), runVad: async () => ({ speechSpans: [span(0, 3), span(7, 10)], confidence: 0.9 }) };
    const out = await detectPauses('x', { deps });
    expect(out.method).toBe('voice');
    const cuts = silencesToCuts(out.silences, { minSec: 0.7, duration: 10 });
    expect(cuts).toEqual([[3.15, 6.85]]);
  });

  it('falls back to the sound level when the model cannot load, and says so', async () => {
    const deps = { audio: audio(10), runVad: async () => { throw new Error('404 model'); } };
    const out = await detectPauses('x', { deps });
    expect(out).toEqual({ silences: [{ start: 3, end: 4 }], method: 'level', note: 'the voice model could not be loaded' });
  });

  it('never turns a video with no speech into one giant pause', async () => {
    const level = [{ start: 0, end: 0.6 }];
    for (const vad of [{ speechSpans: [], confidence: 0 }, { speechSpans: [span(1, 1.2)], confidence: 0.99 }, { speechSpans: [span(1, 9)], confidence: 0.3 }]) {
      const out = await detectPauses('x', { deps: { audio: audio(10, level), runVad: async () => vad } });
      expect(out.method).toBe('level');
      expect(out.silences).toEqual(level);
      expect(out.note).not.toBe('');
    }
  });

  it('passes the stop signal on and rethrows a stop as AbortError, not as a fallback', async () => {
    const ac = new AbortController();
    const runVad = vi.fn(async (_p, signal) => { ac.abort(); throw Object.assign(new Error('VAD cancelled'), { aborted: signal.aborted }); });
    await expect(detectPauses('x', { signal: ac.signal, deps: { audio: audio(10), runVad } })).rejects.toMatchObject({ name: 'AbortError' });
    expect(runVad.mock.calls[0][1]).toBe(ac.signal);
  });

  it('handles a video with no sound', async () => {
    const out = await detectPauses('x', { deps: { audio: audio(0, []), runVad: vi.fn() } });
    expect(out).toMatchObject({ silences: [], method: 'level' });
  });
});
