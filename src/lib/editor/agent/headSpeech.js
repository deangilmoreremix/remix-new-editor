/**
 * Free timed voice for Smart Speech ("Timed voice (free, in your browser)"): HeadTTS, i.e. Kokoro with timing from the model
 * itself. No key, no cost, the text stays on the device. The 92 MB model is downloaded only after an explicit yes.
 * The per-word times, phonemes and visemes are kept for the clip (see speechNativeTiming.js) so captions and visual cues are exact.
 * It never falls back to a paid provider.
 */
import { HEAD_MODEL_MB } from './localVoices.js';
import { rememberNativeTiming } from './speechNativeTiming.js';

const DOWNLOADED_KEY = 'remix.smartSpeech.headModelOk';
const defaultConfirm = ({ sizeMB }) => (typeof globalThis.confirm === 'function'
  ? globalThis.confirm(`The timed voice needs a one-time ${sizeMB} MB download (Kokoro with timing, Apache-2.0 and MIT) to this browser. The text you type stays on your device. Download now?`)
  : false);
const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });

/** Native timing in the shape clips store (seconds), from HeadTTS's millisecond arrays. */
export function nativeTimingFromHead(t, durationSec) {
  const words = (t.words || []).map((w, i) => {
    const startSec = (t.wtimes?.[i] ?? 0) / 1000;
    return { word: String(w).trim(), startSec: Number(startSec.toFixed(3)), endSec: Number((startSec + (t.wdurations?.[i] ?? 0) / 1000).toFixed(3)) };
  }).filter((w) => w.word);
  const visemes = (t.visemes || []).map((v, i) => ({ viseme: v, startSec: Number(((t.vtimes?.[i] ?? 0) / 1000).toFixed(3)), durSec: Number(((t.vdurations?.[i] ?? 0) / 1000).toFixed(3)) }));
  const phonemes = (t.phonemes || []).map((p, i) => ({ phoneme: p, startSec: Number(((t.vtimes?.[i] ?? 0) / 1000).toFixed(3)) }));
  return {
    source: 'native', verified: true, confidence: 0.95,
    speechStartSec: words[0]?.startSec ?? 0, speechEndSec: words.length ? words[words.length - 1].endSec : durationSec,
    words, visemes, phonemes,
  };
}

/** @returns {Promise<string>} a blob: URL of a WAV */
export async function generateHeadSpeech(request, { signal, confirmDownload = defaultConfirm, storage = globalThis.localStorage, run, onProgress } = {}) {
  if (signal?.aborted) throw abort();
  let consented = false;
  try { consented = storage?.getItem(DOWNLOADED_KEY) === '1'; } catch { /* storage blocked */ }
  if (!consented) {
    if (!(await confirmDownload({ sizeMB: HEAD_MODEL_MB }))) {
      throw Object.assign(new Error('The voice model was not downloaded. Pick another voice provider or try again.'), { name: 'AbortError' });
    }
  }
  const synth = run ?? (await import('./headRuntime.js')).synthesizeHead;
  const out = await synth({ text: String(request.text || ''), voice: request.voice, speed: request.speed }, { signal, onProgress });
  if (!out?.wav) throw new Error('The voice returned no audio. Try different text or another voice.');
  // Remembered only after the model really produced audio, so "downloaded" in the voice library is true.
  try { storage?.setItem(DOWNLOADED_KEY, '1'); } catch { /* storage blocked */ }
  const url = URL.createObjectURL(out.wav);
  rememberNativeTiming(url, nativeTimingFromHead(out.timing, out.duration));
  return url;
}
