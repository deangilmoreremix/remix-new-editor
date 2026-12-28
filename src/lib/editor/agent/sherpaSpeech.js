/**
 * On-device speech detection and transcription with sherpa-onnx (WebAssembly) for the analyzer, dubbing and timing:
 *   detectSpeechSegments  where speech is (start/end seconds), no model download beyond the 13 MB engine served by this app
 *   transcribeOnDevice    segments with text, language and (SenseVoice) per-token times; a model is a one-time download
 *   sherpaWordTranscriber a `transcriber` for alignNarration / buildTtsTiming: word times for zh, yue, en, ja, ko
 * Audio and text never leave the device. A model is only downloaded after the person said yes to its size (remembered per
 * model); nothing here ever falls back to a paid provider.
 */
import { SHERPA_MODELS, SHERPA_RUNTIME, sherpaModel } from './sherpaModels.js';

const KEY = (id) => `remix.sherpa.ok:${id}`;
const RATE = 16000;
const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });
const defaultConfirm = ({ sizeMB, label, license }) => (typeof globalThis.confirm === 'function'
  ? globalThis.confirm(`${label} needs a one-time ${sizeMB} MB download (${license}) to this browser. The audio and text stay on your device. Download now?`)
  : false);

/** Absolute URL of the engine folder (the worker cannot resolve relative paths against the page). */
export function sherpaBase(loc = globalThis.location) {
  const root = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  return new URL(`${root}${SHERPA_RUNTIME.base}`, loc?.href || 'http://localhost/').href;
}

/** Mono 16 kHz samples: averages when going down, so speech is not aliased. */
export function resampleTo16k(samples, sampleRate) {
  if (!samples?.length) return new Float32Array(0);
  if (Math.round(sampleRate) === RATE) return Float32Array.from(samples);
  const ratio = sampleRate / RATE;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = i * ratio, b = Math.min(samples.length, (i + 1) * ratio);
    if (ratio > 1) {
      let sum = 0, n = 0;
      for (let k = Math.floor(a); k < Math.ceil(b); k++) { sum += samples[k]; n++; }
      out[i] = n ? sum / n : 0;
    } else {
      const k = Math.floor(a), f = a - k;
      out[i] = samples[k] * (1 - f) + (samples[k + 1] ?? samples[k]) * f;
    }
  }
  return out;
}

const getRun = async (run) => run ?? (await import('../ml/mlClient.js')).runSherpaTask;

/** @returns {Promise<{ segments: Array<{start:number,end:number}>, ms:number }>} */
export async function detectSpeechSegments({ samples, sampleRate, minSilence, minSpeech, threshold }, { signal, run, base } = {}) {
  if (signal?.aborted) throw abort();
  const go = await getRun(run);
  return go('vad', { base: base ?? sherpaBase(), samples: resampleTo16k(samples, sampleRate), minSilence, minSpeech, threshold }, { signal });
}

/**
 * @returns {Promise<{ segments: Array<{start:number,end:number,text:string,lang?:string,tokens?:Array<{t:string,at:number}>}>, model:string, ms:number }>}
 */
export async function transcribeOnDevice({ samples, sampleRate, model = 'whisper-tiny', language }, { signal, confirmDownload = defaultConfirm, storage = globalThis.localStorage, run, onProgress, base } = {}) {
  if (signal?.aborted) throw abort();
  const m = sherpaModel(model);
  if (!m) throw new Error('Unknown speech model.');
  let consented = false;
  try { consented = storage?.getItem(KEY(m.id)) === '1'; } catch { /* storage blocked */ }
  if (!consented) {
    if (!(await confirmDownload({ sizeMB: m.sizeMB, label: m.label, license: m.license, model: m.id }))) {
      throw Object.assign(new Error('The speech model was not downloaded.'), { name: 'AbortError' });
    }
    try { storage?.setItem(KEY(m.id), '1'); } catch { /* storage blocked */ }
  }
  const go = await getRun(run);
  const out = await go('asr', { base: base ?? sherpaBase(), samples: resampleTo16k(samples, sampleRate), model: m, language }, { signal, onProgress });
  return { ...out, model: m.id };
}

/** Words with times from a SenseVoice result's per-token times; whole segments when a model has no token times. */
export function wordsFromSegments(segments, language = 'en') {
  const Seg = globalThis.Intl?.Segmenter;
  const words = [];
  for (const seg of segments || []) {
    const toks = seg.tokens || [];
    if (!toks.length) { if (seg.text) words.push({ word: seg.text, startSec: seg.start, endSec: seg.end }); continue; }
    let joined = ''; const owner = [];
    toks.forEach((t, i) => { for (let c = 0; c < t.t.length; c++) owner.push(i); joined += t.t; });
    const spans = Seg
      ? [...new Seg(language, { granularity: 'word' }).segment(joined)].filter((x) => x.isWordLike).map((x) => [x.index, x.index + x.segment.length])
      : [...joined.matchAll(/\S+/g)].map((x) => [x.index, x.index + x[0].length]);
    for (const [a, b] of spans) {
      const first = owner[a], last = owner[b - 1];
      const startSec = toks[first].at;
      const next = toks[last + 1]?.at ?? seg.end;
      words.push({ word: joined.slice(a, b).trim(), startSec, endSec: Math.max(startSec, Math.min(next, toks[last].at + 0.6)) });
    }
  }
  return words;
}

/** SenseVoice speaks these; they are the languages for which this gives word times. */
export const SHERPA_WORD_TIME_LANGUAGES = sherpaModel('sensevoice').languages;

/** A `transcriber` (samples, sampleRate, language) -> WordTiming[] for alignNarration / buildTtsTiming. */
export function sherpaWordTranscriber(opts = {}) {
  return async (samples, sampleRate, language = 'en') => {
    const lang = String(language).split('-')[0];
    if (!SHERPA_WORD_TIME_LANGUAGES.includes(lang)) throw new Error(`No word times on this device for "${lang}".`);
    const r = await transcribeOnDevice({ samples, sampleRate, model: 'sensevoice', language: lang }, opts);
    return wordsFromSegments(r.segments, lang);
  };
}

/**
 * The sherpa transcriber for this language, only when the person already agreed to the SenseVoice download (it never asks or
 * downloads here); otherwise undefined and the caller keeps its own way of timing.
 */
export function sherpaTranscriberIfReady(language, { storage = globalThis.localStorage, signal } = {}) {
  const lang = String(language || '').split('-')[0];
  if (!SHERPA_WORD_TIME_LANGUAGES.includes(lang)) return undefined;
  let ok = false;
  try { ok = storage?.getItem(KEY('sensevoice')) === '1'; } catch { /* storage blocked */ }
  return ok ? sherpaWordTranscriber({ signal, storage, confirmDownload: async () => false }) : undefined;
}

export { SHERPA_MODELS, SHERPA_RUNTIME };
