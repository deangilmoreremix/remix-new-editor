/**
 * Free Piper voices for Smart Speech ("Piper voices (free, in your browser)"): 124 voices in 34 languages, including Arabic and
 * Chinese. Each voice is its own one-time download (shown before it starts). The text stays on the device. It never falls back to a paid provider.
 * Piper here has no timing output: clip timing is measured or estimated like any other voice.
 */
import { piperVoiceMB } from './piperVoices.js';

const KEY = (voice) => `remix.smartSpeech.piperOk:${voice}`;
const defaultConfirm = ({ sizeMB, voice }) => (typeof globalThis.confirm === 'function'
  ? globalThis.confirm(`The Piper voice ${voice} needs a one-time ${sizeMB} MB download (MIT runtime; the voice has its own licence) to this browser. The text you type stays on your device. Download now?`)
  : false);
const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });

/** @returns {Promise<string>} a blob: URL of a WAV */
export async function generatePiperSpeech(request, { signal, confirmDownload = defaultConfirm, storage = globalThis.localStorage, run, onProgress } = {}) {
  if (signal?.aborted) throw abort();
  const voice = String(request.voice || '');
  if (!voice) throw new Error('Pick a Piper voice first.');
  let consented = false;
  try { consented = storage?.getItem(KEY(voice)) === '1'; } catch { /* storage blocked */ }
  if (!consented) {
    if (!(await confirmDownload({ sizeMB: piperVoiceMB(voice), voice }))) {
      throw Object.assign(new Error('The voice was not downloaded. Pick another voice provider or try again.'), { name: 'AbortError' });
    }
    try { storage?.setItem(KEY(voice), '1'); } catch { /* storage blocked */ }
  }
  const go = run ?? (await import('../ml/mlClient.js')).runPiperTask;
  const out = await go('speak', { text: String(request.text || ''), voice, speed: request.speed }, { signal, onProgress });
  if (!out?.wav) throw new Error('The voice returned no audio. Try different text or another voice.');
  return URL.createObjectURL(out.wav);
}
