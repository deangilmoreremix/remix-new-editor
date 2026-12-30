/**
 * Free text-to-speech on the user's device: Kokoro-82M (Apache-2.0) via
 * kokoro-js. Kept in its own worker because kokoro-js ships its own
 * Transformers.js build.
 *
 * in:  { id, task: 'speak', input: { text, voice, speed } } | { id, task: 'preload' }
 * out: { id, type: 'progress', progress } | { id, type: 'done', result: { wav: Blob } } | { id, type: 'error', message }
 */
import { KokoroTTS, env } from 'kokoro-js';
// kokoro-js pins Transformers.js 3.x, which would load its ONNX runtime from
// a CDN. Serve that exact runtime from our own bundle instead.
import ortMjs from '../../../../node_modules/kokoro-js/node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url';
import ortWasm from '../../../../node_modules/kokoro-js/node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import { LOCAL_MODELS } from './modelRegistry.js';
import { chunkText, concatSamples, encodeWav } from '../../../cinegen/lib/local-ai/wav';

env.wasmPaths = { mjs: new URL(ortMjs, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href };

const ttsByKey = new Map(); // "device:dtype" -> promise
let forceWasm = false; // set after a WebGPU device loss: the rest of this worker's life runs on WASM
let simulateLoss = false; // test hook: the next WebGPU generate fails the way a lost GPU device does
const DEVICE_LOSS = /device.{0,20}(lost|destroyed)|GPUDevice|webgpu.{0,40}(fail|error|lost)|context lost/i;

function load(id, quant) {
  return (async () => {
    const gpu = !forceWasm && !!(self.navigator?.gpu && await self.navigator.gpu.requestAdapter().catch(() => null));
    // dtype: the person's run mode picks full precision ("fp32", larger) or 8-bit ("q8"); WebGPU always used full precision here.
    const dtype = gpu ? 'fp32' : (quant === 'fp32' ? 'fp32' : 'q8');
    const key = `${gpu ? 'webgpu' : 'wasm'}:${dtype}`;
    if (ttsByKey.has(key)) return { tts: await ttsByKey.get(key), device: gpu ? 'webgpu' : 'wasm', dtype };
    const files = new Map();
    const p = KokoroTTS.from_pretrained(LOCAL_MODELS.kokoro.id, {
      device: gpu ? 'webgpu' : 'wasm',
      dtype,
      progress_callback: (e) => {
        if (e.status !== 'progress' || !e.total) return;
        files.set(e.file, [e.loaded, e.total]);
        const [l, t] = [...files.values()].reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
        self.postMessage({ id, type: 'progress', stage: 'download', model: 'kokoro', progress: t ? l / t : 0 });
      },
    });
    ttsByKey.set(key, p);
    p.catch(() => ttsByKey.delete(key));
    return { tts: await p, device: gpu ? 'webgpu' : 'wasm', dtype };
  })();
}

self.onmessage = async ({ data }) => {
  const { id, task, input = {} } = data || {};
  if (!id) return;
  try {
    if (task === 'simulate-device-loss') { simulateLoss = true; self.postMessage({ id, type: 'done', result: { armed: true } }); return; }
    let { tts, device, dtype } = await load(id, input.quant);
    if (task === 'preload') { self.postMessage({ id, type: 'done', result: { key: 'kokoro', device, dtype } }); return; }
    if (task !== 'speak') throw new Error(`Unknown task: ${task}`);
    const text = String(input.text || '').trim();
    if (!text) throw new Error('Nothing to say');
    // kokoro-js cuts what it is given at about 510 phoneme tokens (a few sentences) without saying so, so a long script is spoken sentence by sentence
    // and joined (the same split the in-page engine uses, cinegen audio-runtime kokoroRuntime).
    const voice = input.voice || 'af_heart'; const speed = Number(input.speed) || 1;
    const parts = chunkText(text); let fellBack = false;
    const speakAll = async () => {
      const out = []; let rate = 24000;
      for (const [i, part] of parts.entries()) {
        self.postMessage({ id, type: 'progress', stage: 'speak', model: 'kokoro', progress: i / parts.length, message: `Speaking part ${i + 1} of ${parts.length}` });
        const a = await tts.generate(part, { voice, speed });
        rate = a.sampling_rate; out.push(a.audio, new Float32Array(Math.round(rate * 0.12)));
      }
      return { samples: concatSamples(out), rate };
    };
    let spoken;
    try {
      if (simulateLoss) { simulateLoss = false; throw new Error('GPUDevice was lost (simulated for the recovery check)'); }
      spoken = await speakAll();
    } catch (err) {
      // A lost WebGPU device cannot be reused: reload on WASM and say so, instead of failing the job.
      if (!DEVICE_LOSS.test(String(err?.message || err))) throw err;
      forceWasm = true; fellBack = true;
      self.postMessage({ id, type: 'progress', stage: 'fallback', model: 'kokoro', progress: 0, message: 'The GPU stopped, continuing on WASM' });
      ({ tts, device, dtype } = await load(id, input.quant));
      spoken = await speakAll();
    }
    self.postMessage({ id, type: 'done', result: { wav: encodeWav(spoken.samples, spoken.rate), duration: spoken.samples.length / spoken.rate, device, dtype, fellBack } });
  } catch (err) {
    self.postMessage({ id, type: 'error', message: String(err?.message || err) });
  }
};
