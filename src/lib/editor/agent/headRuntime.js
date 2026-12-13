/**
 * HeadTTS (MIT) in the browser: the Kokoro voice with timing made by the model itself (per-word times, phonemes and visemes).
 * English voices only; the model is a quantised 92 MB download after the person agrees. Cancelling stops its worker.
 * Used only through headSpeech.js, which keeps this heavy import out of the main bundle until it is needed.
 */
import { HeadTTS } from '@met4citizen/headtts';
import workerUrl from '@met4citizen/headtts/modules/worker-tts.mjs?worker&url';

const TRANSFORMERS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.1/dist/transformers.min.js'; // pinned
let instance = null;
let connecting = null;

const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });

function connect(onProgress) {
  if (instance) return Promise.resolve(instance);
  if (connecting) return connecting;
  const origin = globalThis.location?.origin || '';
  const h = new HeadTTS({
    endpoints: ['wasm'], dtypeWasm: 'q8', // 92 MB; the default q4 is 305 MB
    workerModule: new URL(workerUrl, origin || undefined).href,
    transformersModule: TRANSFORMERS,
    dictionaryURL: `${origin}/vendor/headtts/`,
  });
  connecting = h.connect(null, (e) => { if (e?.total) onProgress?.({ loaded: e.loaded, total: e.total }); })
    .then(() => { instance = h; return h; })
    .catch((err) => { try { h.clear?.(); } catch { /* ignore */ } throw err; })
    .finally(() => { connecting = null; });
  return connecting;
}

/** Stop a running synthesis. HeadTTS has no per-job cancel, so the engine is dropped and reconnects (from cache) next time. */
export function disposeHead() { try { instance?.clear?.(); } catch { /* ignore */ } instance = null; }

function pcmToWav(mix, sr) {
  const n = mix.length;
  const out = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o, str) => { for (let i = 0; i < str.length; i++) out.setUint8(o + i, str.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true);
  out.setUint16(22, 1, true); out.setUint32(24, sr, true); out.setUint32(28, sr * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, mix[i])) * 32767, true);
  return new Blob([out], { type: 'audio/wav' });
}

/** @returns {Promise<{ wav: Blob, duration: number, timing: object }>} */
export async function synthesizeHead({ text, voice, speed }, { signal, onProgress } = {}) {
  if (signal?.aborted) throw abort();
  const onAbort = () => disposeHead();
  signal?.addEventListener?.('abort', onAbort, { once: true });
  try {
    const h = await connect(onProgress);
    if (signal?.aborted) throw abort();
    await h.setup({ voice, language: 'en-us', speed: Number(speed) || 1, audioEncoding: 'wav' });
    const msgs = await h.synthesize({ input: String(text) });
    if (signal?.aborted) throw abort();
    const parts = msgs.filter((x) => x.type === 'audio' && x.data?.audio);
    if (!parts.length) throw new Error(msgs.find((x) => x.type === 'error')?.data?.error || 'The voice returned no audio.');
    // HeadTTS answers once per sentence, each with times counted from its own start: lay them end to end.
    const sr = parts[0].data.audio.sampleRate;
    const total = parts.reduce((n, p) => n + p.data.audio.length, 0);
    const samples = new Float32Array(total);
    const merged = { words: [], wtimes: [], wdurations: [], phonemes: [], visemes: [], vtimes: [], vdurations: [] };
    let at = 0;
    for (const p of parts) {
      const d = p.data; const offMs = (at / sr) * 1000;
      samples.set(d.audio.getChannelData(0), at); at += d.audio.length;
      merged.words.push(...(d.words || [])); merged.wdurations.push(...(d.wdurations || []));
      merged.wtimes.push(...(d.wtimes || []).map((t) => t + offMs));
      merged.phonemes.push(...(d.phonemes || [])); merged.visemes.push(...(d.visemes || [])); merged.vdurations.push(...(d.vdurations || []));
      merged.vtimes.push(...(d.vtimes || []).map((t) => t + offMs));
    }
    return { wav: pcmToWav(samples, sr), duration: total / sr, timing: merged };
  } catch (err) {
    if (signal?.aborted) throw abort();
    throw err;
  } finally { signal?.removeEventListener?.('abort', onAbort); }
}
