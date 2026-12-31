/**
 * One Kokoro session in its own worker, so that releasing the voice can END the worker: a WebAssembly memory never shrinks, only
 * ending the thread that owns it gives the memory back (the ONNX proxy worker used to keep all of it after unload).
 *
 * in:  { id, op: 'load', repo, dtype, device } | { id, op: 'generate', text, voice, speed } | { id, op: 'generateFromPhonemes', phonemes, voice, speed }
 * out: { id, type: 'progress', event } | { id, type: 'done', result } | { id, type: 'error', message }
 * Plain .js on purpose (workers must not be TypeScript).
 */
import { KokoroTTS, env } from 'kokoro-js';
import ortMjs from '../../../../node_modules/kokoro-js/node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url';
import ortWasm from '../../../../node_modules/kokoro-js/node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url';

// the ONNX runtime files are the ones bundled with the studio, not the CDN copy
env.wasmPaths = { mjs: new URL(ortMjs, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href };

let tts = null;
const reply = (id, audio) => { const out = { audio: audio.audio, sampling_rate: audio.sampling_rate }; self.postMessage({ id, type: 'done', result: out }, [out.audio.buffer]); };

self.onmessage = async ({ data }) => {
  const { id, op } = data || {};
  if (!id) return;
  try {
    if (op === 'load') {
      tts = await KokoroTTS.from_pretrained(data.repo, { dtype: data.dtype, device: data.device, progress_callback: (event) => self.postMessage({ id, type: 'progress', event }) });
      self.postMessage({ id, type: 'done', result: { ok: true } });
    } else if (!tts) {
      throw new Error('The voice is not loaded.');
    } else if (op === 'generate') {
      reply(id, await tts.generate(data.text, { voice: data.voice, speed: data.speed }));
    } else if (op === 'generateFromPhonemes') {
      reply(id, await tts.generate_from_ids(tts.tokenizer(data.phonemes, { truncation: true }).input_ids, { voice: data.voice, speed: data.speed }));
    } else {
      throw new Error(`Unknown op: ${op}`);
    }
  } catch (err) {
    self.postMessage({ id, type: 'error', message: String(err?.message || err), bare: !(err instanceof Error) });
  }
};
