/* global WebAssembly */
// src/lib/outreach/rnnoiseEngine.js
//
// RNNoise (a small trained noise-suppression network from Xiph.Org / Mozilla, BSD-3-Clause) as a plain WebAssembly module with no
// glue code. The binary is public/models/rnnoise/rnnoise.wasm (see docs/slices/rnnoise.md for its licences, size and checksum).
// This file imports nothing so the same code runs in an AudioWorklet while recording, in the browser for the post-recording
// clean-up, and in Node for the unit tests. RNNoise works on 480-sample frames (10 ms) of 48 kHz mono sound.

export const FRAME = 480;
export const RATE = 48000;
const SCALE = 32768; // RNNoise expects 16-bit-sized floats

export class RnnoiseEngine {
  /** @param {ArrayBuffer|Uint8Array} wasmBinary */
  static async create(wasmBinary) {
    let memory = null;
    const env = {
      emscripten_memcpy_big: (d, s, n) => { new Uint8Array(memory.buffer).copyWithin(d, s, s + n); },
      emscripten_resize_heap: () => 0, // the module's 16 MB is enough for one stream; growing is refused
      __assert_fail: () => { throw new Error('RNNoise assertion failed'); },
    };
    const { instance } = await WebAssembly.instantiate(wasmBinary, { env });
    const x = instance.exports;
    memory = x.memory;
    x.emscripten_stack_init?.();
    x.__wasm_call_ctors?.();
    if (x.rnnoise_get_frame_size() !== FRAME) throw new Error('Unexpected RNNoise frame size.');
    return new RnnoiseEngine(x);
  }

  constructor(x) {
    this.x = x;
    this.state = x.rnnoise_create(0); // 0: the model built into the module
    this.inPtr = x.malloc(FRAME * 4);
    this.outPtr = x.malloc(FRAME * 4);
    if (!this.state || !this.inPtr || !this.outPtr) throw new Error('RNNoise could not start.');
  }

  /**
   * Clean one frame of FRAME samples (floats in [-1, 1]); writes FRAME cleaned samples into `out`.
   * @returns {number} the model's own voice-activity estimate, 0..1
   */
  processFrame(input, out) {
    const heap = new Float32Array(this.x.memory.buffer);
    const i = this.inPtr >> 2; const o = this.outPtr >> 2;
    for (let k = 0; k < FRAME; k += 1) heap[i + k] = (input[k] || 0) * SCALE;
    const vad = this.x.rnnoise_process_frame(this.state, this.outPtr, this.inPtr);
    for (let k = 0; k < FRAME; k += 1) out[k] = heap[o + k] / SCALE;
    return vad;
  }

  destroy() {
    try { this.x.rnnoise_destroy(this.state); this.x.free(this.inPtr); this.x.free(this.outPtr); } catch { /* already gone */ }
    this.state = 0;
  }
}

/** Intensity 0..1 (anything else becomes 0.8). */
export const cleanAmount = (v, d = 0.8) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : d; };

/**
 * Remove noise from a whole recording (mono, 48 kHz). `amount` 0..1 mixes the cleaned sound with the original:
 * 1 = fully cleaned, 0.5 = half and half, 0 = untouched. The result has the same length as the input.
 * @param {Float32Array} samples
 * @param {RnnoiseEngine} engine  a fresh engine (its state remembers the last frames, so use one per recording)
 * @param {{ amount?: number, onProgress?: (p:number)=>void }} [o]
 */
export function denoiseSamples(samples, engine, { amount = 0.8, onProgress } = {}) {
  const a = cleanAmount(amount);
  const out = new Float32Array(samples.length);
  const inF = new Float32Array(FRAME); const outF = new Float32Array(FRAME);
  const frames = Math.ceil(samples.length / FRAME);
  // The module answers one frame late: what comes out for frame k is the cleaned frame k-1 (measured: 479 samples of lag). One more
  // frame of silence flushes the last one, and each cleaned frame is mixed with the original frame it belongs to, so a strength
  // between 0 and 1 does not comb-filter the voice.
  for (let f = 0; f <= frames; f += 1) {
    const at = f * FRAME;
    inF.fill(0); if (at < samples.length) inF.set(samples.subarray(at, Math.min(samples.length, at + FRAME)));
    engine.processFrame(inF, outF);
    if (f === 0) continue;
    const start = (f - 1) * FRAME; const n = Math.min(FRAME, samples.length - start);
    for (let k = 0; k < n; k += 1) out[start + k] = samples[start + k] * (1 - a) + outF[k] * a;
    if (onProgress && f % 200 === 0) onProgress(f / frames);
  }
  onProgress?.(1);
  return out;
}
