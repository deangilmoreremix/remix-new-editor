/**
 * Phonemes for the non-English Kokoro voices (Spanish, French, Hindi, Italian, Brazilian Portuguese): the text front end kokoro-js lacks
 * (it only does English). eSpeak NG (WebAssembly, GPL-3.0) runs in kokoroPhonemizer.worker.js and is never loaded unless a non-English voice is used.
 * Its 24 MB language data is downloaded only after the person agrees (`confirmDownload` is asked with the size first), then kept in the browser.
 *
 * Japanese and Mandarin have no JavaScript front end (misaki uses pyopenjtalk and pypinyin): they are refused here with that reason, never faked.
 */
import { KOKORO_ESPEAK_VOICE, KOKORO_BLOCKED, PHONEMIZER_MB, kokoroLanguageOf } from './localVoices.js';

export const PHONEMIZER_FLAG = 'remix.smartSpeech.kokoroPhonemizerOk';

const defaultConfirm = ({ sizeMB }) => (typeof globalThis.confirm === 'function'
  ? globalThis.confirm(`This voice needs a one-time ${sizeMB} MB download (eSpeak NG phonemizer, GPL-3.0) to this browser. The text you type stays on your device. Download now?`)
  : false);

/** The eSpeak voice for a Kokoro voice id; throws the exact reason for Japanese / Mandarin or an unknown language. */
export function espeakVoiceFor(voiceId) {
  const lang = kokoroLanguageOf(voiceId);
  if (KOKORO_BLOCKED[lang]) throw new Error(KOKORO_BLOCKED[lang]);
  const v = KOKORO_ESPEAK_VOICE[lang];
  if (!v) throw new Error(`The voice "${voiceId}" does not need the phonemizer (it is English).`);
  return v;
}

export const isPhonemizerReady = (storage = globalThis.localStorage) => { try { return storage?.getItem(PHONEMIZER_FLAG) === '1'; } catch { return false; } };

/**
 * Asks before the first download. Resolves when the phonemizer may be used; throws an AbortError when the person says no.
 * Nothing is fetched here: the worker starts (and downloads) only on the first phonemize() call.
 */
export async function ensurePhonemizerConsent({ confirmDownload = defaultConfirm, storage = globalThis.localStorage } = {}) {
  if (isPhonemizerReady(storage)) return;
  if (!(await confirmDownload({ sizeMB: PHONEMIZER_MB, what: 'phonemizer' }))) {
    throw Object.assign(new Error('The phonemizer was not downloaded, so this voice was not run. Pick an English voice or try again.'), { name: 'AbortError' });
  }
}

/** One piece of text -> Kokoro phonemes (the worker is created on first use). */
export async function phonemize(text, voiceId, { signal, onProgress, run, storage = globalThis.localStorage } = {}) {
  const voice = espeakVoiceFor(voiceId);
  const task = run ?? (await import('../ml/mlClient.js')).runPhonemizerTask;
  const out = await task('phonemize', { text: String(text || ''), voice }, { signal, onProgress });
  if (!out?.phonemes) throw new Error('The phonemizer returned nothing for this text.');
  try { storage?.setItem(PHONEMIZER_FLAG, '1'); } catch { /* storage blocked */ }
  return out.phonemes;
}
