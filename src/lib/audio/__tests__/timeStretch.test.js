import { describe, it, expect } from 'vitest';
import { stretchMono, MIN_STRETCH } from '../timeStretch.js';
import { encodeWav16 } from '../pcm.js';

const SR = 48000;
const sine = (hz, sec, amp = 0.5) => Float32Array.from({ length: Math.round(sec * SR) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));

/** The frequency (Hz, 1 Hz steps) with the most energy, by Goertzel sweep: a sine's dominant frequency. */
function dominantHz(x, lo = 50, hi = 2000) {
  let best = 0; let bestP = -1;
  for (let f = lo; f <= hi; f++) {
    const w = (2 * Math.PI * f) / SR; const c = 2 * Math.cos(w);
    let s1 = 0; let s2 = 0;
    for (let i = 0; i < x.length; i++) { const s = x[i] + c * s1 - s2; s2 = s1; s1 = s; }
    const p = s1 * s1 + s2 * s2 - c * s1 * s2;
    if (p > bestP) { bestP = p; best = f; }
  }
  return best;
}
const rms = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);

describe('stretchMono (SoundTouch)', () => {
  it.each([1.1, 1.25])('a %s× stretch is that much shorter and the pitch does not move', async (rate) => {
    const x = sine(440, 4);
    const y = await stretchMono(x, rate);
    expect(y.length / x.length).toBeCloseTo(1 / rate, 2);
    // dominant frequency of the steady middle of each, before and after
    const mid = (a) => a.subarray(Math.floor(a.length * 0.25), Math.floor(a.length * 0.25) + SR);
    expect(dominantHz(mid(x))).toBe(440);
    expect(dominantHz(mid(y))).toBe(440);
    // the level is kept (no gain change, no silence)
    expect(rms(mid(y)) / rms(mid(x))).toBeGreaterThan(0.9);
    expect(rms(mid(y)) / rms(mid(x))).toBeLessThan(1.1);
  });

  it('a speech-like voiced signal (200 Hz fundamental + harmonics) keeps its fundamental', async () => {
    const x = Float32Array.from({ length: 3 * SR }, (_, i) => [1, 0.5, 0.25, 0.12].reduce((a, g, k) => a + g * Math.sin((2 * Math.PI * 200 * (k + 1) * i) / SR), 0) * 0.2);
    const y = await stretchMono(x, 1.25);
    expect(dominantHz(y.subarray(SR / 2, SR / 2 + SR), 100, 400)).toBe(200);
  });

  it('keeps the end of the speech: the last second is not lost to the filter flush', async () => {
    const x = new Float32Array(3 * SR);
    x.set(sine(440, 1), 2 * SR); // the only sound is in the last second
    const y = await stretchMono(x, 1.25);
    const tail = y.subarray(y.length - Math.round(0.6 * SR));
    expect(rms(tail)).toBeGreaterThan(0.2);
  });

  it('rate 1 returns an identical copy and an out-of-range rate is refused', async () => {
    const x = sine(300, 0.5);
    const y = await stretchMono(x, 1);
    expect(y).not.toBe(x); expect(Array.from(y.subarray(0, 50))).toEqual(Array.from(x.subarray(0, 50)));
    await expect(stretchMono(x, MIN_STRETCH - 0.01)).rejects.toThrow(RangeError);
  });

  it('encodes what it returns as a readable WAV', async () => {
    const y = await stretchMono(sine(440, 1), 1.2);
    const wav = encodeWav16(y, SR);
    const b = new Uint8Array(await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsArrayBuffer(wav); }));
    expect(String.fromCharCode(...b.subarray(0, 4))).toBe('RIFF');
    expect(b.length).toBe(44 + y.length * 2);
  });
});
