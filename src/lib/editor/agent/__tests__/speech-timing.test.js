import { describe, it, expect } from 'vitest';
import { buildTtsTiming } from '../speechTiming.js';

const tone = (sec, sr = 16000) => { const a = new Float32Array(sec * sr); for (let i = Math.floor(0.3 * sr); i < Math.floor((sec - 0.3) * sr); i++) a[i] = 0.3 * Math.sin(i / 20); return { samples: a, sampleRate: sr }; };

describe('buildTtsTiming', () => {
  it('labels timing as estimated (not verified) when no recogniser is available', async () => {
    const t = await buildTtsTiming({ url: 'x', script: 'Hello Dana from ABC Roofing', decodeAudio: async () => tone(4), transcriber: undefined });
    // cachedTranscriber needs a browser cache; in tests it resolves to undefined
    expect(t.source).toBe('estimated');
    expect(t.verified).toBe(false);
    expect(t.confidence).toBeLessThanOrEqual(0.4);
    expect(t.words.map((w) => w.word)).toEqual(['Hello', 'Dana', 'from', 'ABC', 'Roofing']);
    expect(t.speechStartSec).toBeGreaterThan(0.2);
    expect(t.captions.length).toBeGreaterThan(0);
  });
  it('uses recognised words when a transcriber is given', async () => {
    const heard = [['Hello', 0.4, 0.8], ['Dana', 0.9, 1.3], ['from', 1.4, 1.6], ['ABC', 1.7, 2.1], ['Roofing', 2.2, 2.8]].map(([word, startSec, endSec]) => ({ word, startSec, endSec }));
    const t = await buildTtsTiming({ url: 'x', script: 'Hello Dana from ABC Roofing', decodeAudio: async () => tone(4), transcriber: async () => heard });
    expect(t.source).toBe('transcribed');
    expect(t.verified).toBe(true);
    expect(t.words[1]).toMatchObject({ word: 'Dana', startSec: 0.9 });
  });
  it('returns null (clip still added) when the audio cannot be decoded', async () => {
    expect(await buildTtsTiming({ url: 'x', script: 'a', decodeAudio: async () => { throw new Error('no'); } })).toBeNull();
  });
});
