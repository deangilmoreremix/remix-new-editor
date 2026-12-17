/**
 * Free multilingual speech for Smart Speech ("Multilingual voice" provider): Supertonic 3 in the user's browser (supertonic.worker.js).
 * No key, no per-use cost, the text never leaves the device. The model (398 MB) is downloaded only after an explicit yes.
 *
 * It never falls back to a paid provider: a failure is shown as an error and the person chooses what to do next.
 */
import { MULTI_MODEL_MB } from './localVoices.js';

const DOWNLOADED_KEY = 'remix.smartSpeech.multiModelOk';
const defaultConfirm = ({ sizeMB }) => (typeof globalThis.confirm === 'function'
  ? globalThis.confirm(`The multilingual voice needs a one-time ${sizeMB} MB download (Supertonic 3, OpenRAIL-M licence) to this browser. The text you type stays on your device. Download now?`)
  : false);

const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });

/**
 * @param {{ text: string, voice?: string, language?: string, speed?: number }} request  already-resolved text
 * @returns {Promise<string>} a blob: URL of a WAV
 */
export async function generateMultilingualSpeech(request, { signal, confirmDownload = defaultConfirm, storage = globalThis.localStorage, runVoice, onProgress } = {}) {
  if (signal?.aborted) throw abort();
  const run = runVoice ?? (await import('../ml/mlClient.js')).runSupertonicTask;
  let consented = false;
  try { consented = storage?.getItem(DOWNLOADED_KEY) === '1'; } catch { /* storage blocked */ }
  if (!consented) {
    if (!(await confirmDownload({ sizeMB: MULTI_MODEL_MB }))) {
      throw Object.assign(new Error('The voice model was not downloaded. Pick another voice provider or try again.'), { name: 'AbortError' });
    }
  }
  const out = await run('speak', { text: String(request.text || ''), voice: request.voice, language: request.language, speed: request.speed }, { signal, onProgress });
  if (!out?.wav) throw new Error('The voice returned no audio. Try different text or another voice.');
  try { storage?.setItem(DOWNLOADED_KEY, '1'); } catch { /* storage blocked */ }
  return URL.createObjectURL(out.wav);
}
