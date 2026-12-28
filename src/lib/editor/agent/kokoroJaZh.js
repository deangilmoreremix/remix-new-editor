/**
 * Japanese and Mandarin Kokoro voices (jf_*, jm_*, zf_*, zm_*) for the Local voice provider.
 *
 * kokoro-js only has an English text front end. misaki's Japanese and Mandarin front ends are Python only, so they are re-implemented in JavaScript
 * (../ml/kokoroJaFrontend.js and kokoroZhFrontend.js, checked against the Python original) and run in ../ml/kokoroJaZh.worker.js. That worker
 * and its dictionaries are never loaded for an English voice, and a Japanese / Mandarin voice asks before the first download, with the size.
 *
 * Both languages use the Kokoro v1.0 model the English voices use (no second model): the zh_* and ja_* voice files ship in kokoro-js 1.2.1 and were
 * trained with these phoneme sets.
 */
import { createWorkerClient } from '../ml/mlClient.js';
import { kokoroJaZhLang, JAZH_DOWNLOAD, JAZH_FLAG } from './kokoroJaZhVoices.js';

const client = createWorkerClient(() => new Worker(new URL('../ml/kokoroJaZh.worker.js', import.meta.url), { type: 'module' }));
export const terminateJaZhWorker = () => client.terminate();

const flagReady = (lang, storage) => { try { return storage?.getItem(JAZH_FLAG(lang)) === '1'; } catch { return false; } };
export const isJaZhReady = (lang, storage = globalThis.localStorage) => flagReady(lang, storage);

const defaultConfirm = ({ sizeMB, what }) => (typeof globalThis.confirm === 'function'
  ? globalThis.confirm(`This voice needs a one-time ${sizeMB} MB download to this browser: ${what}. The text you type stays on your device. Download now?`)
  : false);

/** Asks before the first download of a language's front end; throws an AbortError when the person says no. Nothing is fetched here. */
export async function ensureJaZhConsent(lang, { confirmDownload = defaultConfirm, storage = globalThis.localStorage } = {}) {
  if (flagReady(lang, storage)) return;
  const d = JAZH_DOWNLOAD[lang];
  if (!d) throw new Error(`Unsupported language: ${lang}`);
  if (!(await confirmDownload({ sizeMB: d.mb, what: d.what, kind: 'kokoro-ja-zh' }))) {
    throw Object.assign(new Error('The text dictionary was not downloaded, so this voice was not run. Pick another voice or try again.'), { name: 'AbortError' });
  }
}

/** Text -> Kokoro phoneme strings (one per run of the model, each under its 510-token limit) for a Japanese / Mandarin voice. The worker and its dictionaries load on first use. */
export async function phonemizeJaZh(text, voice, { signal, onProgress, run, storage = globalThis.localStorage } = {}) {
  const lang = kokoroJaZhLang(voice);
  if (!lang) throw new Error(`"${voice}" is not a Japanese or Mandarin voice.`);
  const task = run ?? ((t, i, o) => client.run(t, i, o));
  const out = await task('phonemize', { text: String(text || ''), lang }, { signal, onProgress });
  if (!out?.chunks?.length) throw new Error('The text front end returned nothing for this text.');
  try { storage?.setItem(JAZH_FLAG(lang), '1'); } catch { /* storage blocked */ }
  return out.chunks;
}
