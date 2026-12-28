// @vitest-environment node
// The real RNNoise WebAssembly module (public/models/rnnoise/rnnoise.wasm) run on a generated noisy speech-like clip.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { RnnoiseEngine, denoiseSamples, cleanAmount, FRAME } from '../rnnoiseEngine.js';
import { noisyClip, rmsOver, db } from './rnnoiseFixture.js';

const WASM = fs.readFileSync(path.resolve(__dirname, '../../../../public/models/rnnoise/rnnoise.wasm'));
let clip;
beforeAll(() => { clip = noisyClip({ seconds: 8, seed: 7, noiseRms: 0.02 }); });
const run = async (amount) => denoiseSamples(clip.mix, await RnnoiseEngine.create(WASM), { amount });

describe('RNNoise engine (real WebAssembly)', () => {
  it('ships the file whose licence and size are recorded in docs/slices/rnnoise.md', () => {
    expect(WASM.length).toBe(152656);
  });

  it('starts, reports a 480-sample frame, and processes a frame', async () => {
    const e = await RnnoiseEngine.create(WASM);
    const out = new Float32Array(FRAME);
    const vad = e.processFrame(new Float32Array(FRAME), out);
    expect(vad).toBeGreaterThanOrEqual(0); expect(vad).toBeLessThanOrEqual(1);
    e.destroy();
  });

  it('keeps the length and does not touch the sound at amount 0', async () => {
    const o = await run(0);
    expect(o.length).toBe(clip.mix.length);
    expect(Array.from(o.slice(1000, 1010))).toEqual(Array.from(clip.mix.slice(1000, 1010)));
  });

  it('a clip that is not a multiple of the frame size keeps its exact length', async () => {
    const e = await RnnoiseEngine.create(WASM);
    expect(denoiseSamples(clip.mix.subarray(0, 12345), e, { amount: 1 }).length).toBe(12345);
  });

  it('lowers the noise floor in the pauses a lot and keeps the speech level (measured)', async () => {
    const pauses = clip.spans.pause; const speech = clip.spans.speech;
    expect(pauses.length).toBeGreaterThanOrEqual(3);
    const floorIn = db(rmsOver(clip.mix, pauses)); const speechIn = db(rmsOver(clip.mix, speech));
    const rows = [];
    for (const amount of [0.5, 0.8, 1]) {
      const o = await run(amount);
      rows.push({ amount, floorOut: db(rmsOver(o, pauses)), speechOut: db(rmsOver(o, speech)) });
    }
    console.log(`RNNoise measurement (synthetic clip): noise floor in ${floorIn.toFixed(1)} dBFS, speech in ${speechIn.toFixed(1)} dBFS\n${rows.map((r) => `  strength ${r.amount}: noise floor ${r.floorOut.toFixed(1)} dBFS (${(r.floorOut - floorIn).toFixed(1)} dB), speech ${r.speechOut.toFixed(1)} dBFS (${(r.speechOut - speechIn).toFixed(1)} dB)`).join('\n')}`);
    const full = rows.find((r) => r.amount === 1);
    expect(full.floorOut).toBeLessThan(floorIn - 15);          // at least 15 dB quieter between words
    expect(full.speechOut).toBeGreaterThan(speechIn - 3);      // speech within 3 dB of where it was
    expect(rows[0].floorOut).toBeGreaterThan(full.floorOut);   // less strength leaves more noise
  });

  it('keeps the cleaned sound lined up with the original (no lag, so a partial strength does not comb-filter)', async () => {
    const quiet = noisyClip({ seconds: 4, seed: 3, noiseRms: 0.002 });
    const o = denoiseSamples(quiet.mix, await RnnoiseEngine.create(WASM), { amount: 1 });
    const [a, b] = quiet.spans.speech[1]; let best = -Infinity; let lag = 0;
    for (let l = -600; l <= 600; l += 1) { let s = 0; for (let i = a + 100; i < b - 100; i += 1) s += quiet.mix[i] * o[i + l]; if (s > best) { best = s; lag = l; } }
    expect(Math.abs(lag)).toBeLessThanOrEqual(3);
  });

  it('cleanAmount clamps', () => {
    expect(cleanAmount(2)).toBe(1); expect(cleanAmount(-1)).toBe(0); expect(cleanAmount('x')).toBe(0.8); expect(cleanAmount(undefined, 1)).toBe(1);
  });
});
