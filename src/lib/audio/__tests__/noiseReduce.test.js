import { describe, it, expect } from 'vitest';
import { denoiseMono48k, RNNOISE_RATE } from '../noiseReduce.js';

const SR = RNNOISE_RATE;
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
const noise = (n, amp) => Float32Array.from({ length: n }, () => rnd() * 2 * amp);
const rms = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / Math.max(1, x.length));
const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));

describe('denoiseMono48k (RNNoise wasm)', () => {
  it('loads in Node, keeps the length, and quietens noise-only audio by well over 10 dB', async () => {
    const x = noise(2 * SR, 0.05);
    const y = await denoiseMono48k(x);
    expect(y.length).toBe(x.length);
    const after = y.subarray(SR / 2); // skip the first half second while the network settles
    expect(db(rms(x.subarray(SR / 2))) - db(rms(after))).toBeGreaterThan(10);
  });

  it('keeps a voiced, speech-like burst while removing the hiss around it', async () => {
    const n = 4 * SR;
    const voiced = (i) => (i >= SR && i < 3 * SR
      ? [1, 0.6, 0.4, 0.25, 0.15].reduce((a, g, k) => a + g * Math.sin((2 * Math.PI * 150 * (k + 1) * i) / SR + k), 0) * 0.12 * (0.6 + 0.4 * Math.sin((2 * Math.PI * 4 * i) / SR))
      : 0);
    const hiss = noise(n, 0.03);
    const x = Float32Array.from({ length: n }, (_, i) => voiced(i) + hiss[i]);
    const y = await denoiseMono48k(x);
    const win = (a, s, e) => a.subarray(Math.round(s * SR), Math.round(e * SR));
    const hissBefore = db(rms(win(x, 0.2, 0.9))); const hissAfter = db(rms(win(y, 0.2, 0.9)));
    const voiceBefore = db(rms(win(x, 1.5, 2.5))); const voiceAfter = db(rms(win(y, 1.5, 2.5)));
    expect(hissBefore - hissAfter).toBeGreaterThan(10);
    expect(voiceBefore - voiceAfter).toBeLessThan(6); // the voiced part is mostly kept
  });

  it('puts the words back where they were (the 20 ms RNNoise delay is removed)', async () => {
    // a click train is easy to locate: the cleaned clicks must land within 2 ms of the input clicks
    const n = 3 * SR;
    const x = Float32Array.from({ length: n }, (_, i) => (i % 9600 < 2400 ? [1, 0.6, 0.4, 0.25].reduce((a, g, k) => a + g * Math.sin((2 * Math.PI * 140 * (k + 1) * i) / SR), 0) * 0.15 : 0) + 0.002 * (i % 7 - 3));
    const y = await denoiseMono48k(x);
    let best = 0; let bestLag = 0;
    for (let lag = -2000; lag <= 2000; lag += 8) { let c = 0; for (let i = 4800; i < n - 4800; i += 3) c += x[i] * y[i + lag]; if (c > best) { best = c; bestLag = lag; } }
    expect(Math.abs(bestLag)).toBeLessThanOrEqual(96);
  });

  it('can be stopped', async () => {
    const ctl = new AbortController(); ctl.abort();
    await expect(denoiseMono48k(noise(SR, 0.05), { signal: ctl.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
