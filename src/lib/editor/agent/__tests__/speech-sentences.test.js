import { describe, expect, it, vi } from 'vitest';
import { splitSentences, stitchSentences, encodeWav, createSentenceVoicer, resample } from '../speechSentences.js';

const tone = (sec, rate = 1000, v = 0.5) => ({ samples: new Float32Array(Math.round(sec * rate)).fill(v), sampleRate: rate });

describe('splitSentences', () => {
  it('splits on end marks, keeps them, and keeps names, numbers and abbreviations together', () => {
    expect(splitSentences('Hi Sarah. Welcome to Acme Dental! Is 3.5 ok? Yes.')).toEqual(['Hi Sarah.', 'Welcome to Acme Dental!', 'Is 3.5 ok?', 'Yes.']);
    expect(splitSentences('No end mark here')).toEqual(['No end mark here']);
    expect(splitSentences('  ')).toEqual([]);
    expect(splitSentences('これは一つ。 二つ目です。')).toEqual(['これは一つ。', '二つ目です。']);
  });
});

describe('stitchSentences', () => {
  it('puts real silence between sentences, none after the last, and reports where each sentence sits', () => {
    const r = stitchSentences([tone(1), tone(2), tone(0.5)], 0.4);
    expect(r.samples.length / r.sampleRate).toBeCloseTo(1 + 0.4 + 2 + 0.4 + 0.5, 3);
    expect(r.bounds.map((b) => [b.startSec.toFixed(2), b.endSec.toFixed(2)])).toEqual([['0.00', '1.00'], ['1.40', '3.40'], ['3.80', '4.30']]);
    expect(r.samples[1200]).toBe(0); // inside the first pause
    expect(r.samples[500]).toBeCloseTo(0.5);
  });
  it('joins with no gap at zero, and resamples a part that has another rate', () => {
    expect(stitchSentences([tone(1), tone(1)], 0).samples.length).toBe(2000);
    expect(resample(new Float32Array(2000), 2000, 1000).length).toBe(1000);
    expect(stitchSentences([tone(1, 1000), tone(1, 2000)], 0).samples.length).toBe(2000);
  });
  it('writes a WAV the browser can read', async () => {
    const blob = encodeWav(new Float32Array(500).fill(0.25), 8000);
    const buf = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsArrayBuffer(blob); });
    const b = new DataView(buf);
    expect(String.fromCharCode(b.getUint8(0), b.getUint8(1), b.getUint8(2), b.getUint8(3))).toBe('RIFF');
    expect(b.getUint32(24, true)).toBe(8000);
    expect(b.getUint32(40, true)).toBe(1000);
  });
});

describe('createSentenceVoicer', () => {
  const make = () => {
    const generate = vi.fn(async (t) => ({ url: `u:${t}` }));
    const decode = vi.fn(async (u) => tone(u.length / 10));
    return { generate, decode, v: createSentenceVoicer({ generate, decode }) };
  };
  it('voices only the sentences that changed', async () => {
    const { generate, v } = make();
    const first = await v.voiceLine(['Hello there.', 'Book today.'], { pauseSec: 0.2 });
    expect(generate).toHaveBeenCalledTimes(2);
    expect(first).toMatchObject({ reused: 0, voiced: 2 });
    const second = await v.voiceLine(['Hello there.', 'Book now!'], { pauseSec: 0.2 });
    expect(generate).toHaveBeenCalledTimes(3);
    expect(second).toMatchObject({ reused: 1, voiced: 1 });
  });
  it('a sentence voiced for a preview is reused by the line, and a different voice setting voices it again', async () => {
    const { generate, v } = make();
    await v.voice('Hello there.', { settingsKey: 'ryan' });
    expect(v.has('Hello there.', 'ryan')).toBe(true);
    await v.voiceLine(['Hello there.'], { settingsKey: 'ryan' });
    expect(generate).toHaveBeenCalledTimes(1);
    await v.voiceLine(['Hello there.'], { settingsKey: 'amy' });
    expect(generate).toHaveBeenCalledTimes(2);
  });
  it('"voice again" bypasses the cache for that sentence only, and a stop is honoured', async () => {
    const { generate, v } = make();
    await v.voiceLine(['A one.', 'B two.']);
    await v.voice('A one.', { fresh: true });
    expect(generate).toHaveBeenCalledTimes(3);
    const ac = new AbortController(); ac.abort();
    await expect(v.voiceLine(['C three.'], { signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('refuses an engine that returns no audio', async () => {
    const v = createSentenceVoicer({ generate: async () => ({}), decode: async () => tone(1) });
    await expect(v.voice('x.')).rejects.toThrow(/no audio/);
  });
});
