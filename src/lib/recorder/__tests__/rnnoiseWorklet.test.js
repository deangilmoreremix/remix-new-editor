// @vitest-environment node
// The AudioWorklet processor, driven the way the browser drives it (128-sample blocks) with the real WebAssembly module.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { noisyClip, rmsOver, db } from '../../outreach/__tests__/rnnoiseFixture.js';

const WASM = fs.readFileSync(path.resolve(__dirname, '../../../../public/models/rnnoise/rnnoise.wasm'));

async function loadProcessor() {
  let Registered;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = {}; } };
  globalThis.registerProcessor = (name, C) => { Registered = { name, C }; };
  await import('../rnnoise.worklet.js');
  return Registered;
}

describe('rnnoise worklet', () => {
  it('registers, passes sound through until the model is ready, then removes noise', async () => {
    const { name, C } = await loadProcessor();
    expect(name).toBe('rnnoise-suppressor');
    const ready = new Promise((resolve) => { globalThis.__ready = resolve; });
    const p = new C({ processorOptions: { wasmBinary: WASM, amount: 1 } });
    p.port.postMessage = (m) => { if (m === 'ready') globalThis.__ready(); };
    // before ready: pass-through
    const blk = new Float32Array(128).fill(0.2); const out0 = [new Float32Array(128)];
    p.process([[blk]], [out0]);
    expect(out0[0][5]).toBeCloseTo(0.2);
    await ready;
    const clip = noisyClip({ seconds: 6, seed: 7, noiseRms: 0.02 });
    const out = new Float32Array(clip.mix.length);
    for (let i = 0; i + 128 <= clip.mix.length; i += 128) {
      const o = [new Float32Array(128)];
      p.process([[clip.mix.subarray(i, i + 128)]], [o]);
      out.set(o[0], i);
    }
    // the processor answers about 20 ms (960 samples) late: line the output up with the input before measuring
    const LAT = 960; const aligned = out.subarray(LAT);
    const shift = (spans) => spans.map(([a, b]) => [a, Math.min(b, aligned.length)]).filter(([a, b]) => b > a);
    const floorIn = db(rmsOver(clip.mix, shift(clip.spans.pause))); const floorOut = db(rmsOver(aligned, shift(clip.spans.pause)));
    const speechIn = db(rmsOver(clip.mix, shift(clip.spans.speech))); const speechOut = db(rmsOver(aligned, shift(clip.spans.speech)));
    expect(floorOut).toBeLessThan(floorIn - 15);
    expect(speechOut).toBeGreaterThan(speechIn - 3);
    p.port.onmessage({ data: 'destroy' });
    expect(p.process([[blk]], [out0])).toBe(false);
  });
});
