/**
 * Noise reduction for recorded or uploaded speech with RNNoise (Xiph, BSD-3-Clause; WebAssembly build `@jitsi/rnnoise-wasm`, Apache-2.0).
 *
 * RNNoise is a small recurrent network (about 100 KB of weights) that works on 10 ms frames of 48 kHz mono audio, so it runs in real
 * time on a phone and needs no GPU or download beyond its own ~2 MB chunk, loaded on first use. It suppresses steady and
 * non-speech noise (hiss, hum, fans, room tone); it is not a source separator: loud competing voices or music stay.
 * Same function for the preview and the export: the cleaned WAV replaces the file on the track.
 */
import { decodeToMono, encodeWav16 } from './pcm.js';

export const RNNOISE_RATE = 48000;
const FRAME = 480;
const SCALE = 32768; // RNNoise works on 16-bit-range floats
/** RNNoise answers 960 samples (20 ms, two frames) late; measured against a known clean line. The output is shifted back so words stay where they were. */
export const RNNOISE_LATENCY = 960;

let modulePromise = null;
const loadModule = () => {
  modulePromise ||= import('@jitsi/rnnoise-wasm/dist/rnnoise-sync.js').then(async (m) => {
    const mod = await m.default();
    if (mod.ready) await mod.ready;
    return mod;
  }).catch((e) => { modulePromise = null; throw e; });
  return modulePromise;
};

/**
 * @param {Float32Array} samples mono, 48 kHz, -1..1
 * @param {{ onProgress?: (done: number) => void, signal?: AbortSignal }} [opts]
 * @returns {Promise<Float32Array>} same length
 */
export async function denoiseMono48k(samples, { onProgress, signal } = {}) {
  const M = await loadModule();
  const state = M._rnnoise_create();
  const ptr = M._malloc(FRAME * 4);
  const out = new Float32Array(samples.length);
  const padded = samples.length + RNNOISE_LATENCY;
  try {
    const frames = Math.ceil(padded / FRAME);
    for (let f = 0; f < frames; f++) {
      if (signal?.aborted) throw Object.assign(new Error('Stopped.'), { name: 'AbortError' });
      const o = f * FRAME;
      let heap = M.HEAPF32;
      const base = ptr >> 2;
      for (let i = 0; i < FRAME; i++) heap[base + i] = (o + i < samples.length ? samples[o + i] : 0) * SCALE;
      M._rnnoise_process_frame(state, ptr, ptr);
      heap = M.HEAPF32;
      for (let i = 0; i < FRAME; i++) { const k = o + i - RNNOISE_LATENCY; if (k >= 0 && k < out.length) out[k] = heap[base + i] / SCALE; }
      if (f % 400 === 399) { onProgress?.(f / frames); await new Promise((r) => setTimeout(r, 0)); }
    }
  } finally { M._free(ptr); M._rnnoise_destroy(state); }
  return out;
}

/**
 * Cleans an audio file (any format the browser decodes). Returns a 48 kHz mono 16-bit WAV of the same length.
 * @returns {Promise<{ blob: Blob, durationSec: number }>}
 */
export async function denoiseAudio(source, opts = {}) {
  const { samples } = await decodeToMono(source, RNNOISE_RATE);
  const clean = await denoiseMono48k(samples, opts);
  return { blob: encodeWav16(clean, RNNOISE_RATE), durationSec: clean.length / RNNOISE_RATE };
}
