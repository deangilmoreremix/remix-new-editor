/**
 * Free local speech for Smart Speech ("Local voice" provider): runs Kokoro in the user's browser through the shared
 * LocalVoiceEngine (model consent + cache + queue + WebGPU->WASM fallback come from CineGen's AudioModelManager).
 * No API key, no per-use cost, and the text never leaves the device. Engine code is imported on first use only.
 *
 * The model is never downloaded without an explicit yes: `confirmDownload` is asked once, before the first download.
 */
import { LOCAL_MODEL_MB, kokoroLanguageOf } from './localVoices.js';
import { ensurePhonemizerConsent, espeakVoiceFor } from './kokoroPhonemizer.js';
import { kokoroJaZhLang } from './kokoroJaZhVoices.js';

/** "Nguyen = win" per line -> { Nguyen: 'win' }. */
export function parsePronunciations(text) {
  const out = {};
  for (const line of String(text || '').split('\n')) {
    const i = line.indexOf('=');
    if (i > 0 && line.slice(0, i).trim() && line.slice(i + 1).trim()) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

/** This engine's seat at the shared heavy-model gate: one heavy voice engine at a time, idle ones released (their memory freed, files kept). */
const kokoroClient = { name: 'kokoro', manager: null, modelId: '', isLoaded() { return !!this.manager?.hasRuntime?.(this.modelId); }, release() { return this.manager?.release?.(this.modelId); } };
let enginePromise = null; let engineModel = '';
/** The run mode picks the Kokoro file: Quality loads the full-precision model (326 MB), the others the 8-bit one (93 MB). */
const modelIdForMode = () => { try { return globalThis.localStorage?.getItem('remix.models.runMode') === 'quality' ? 'kokoro-82m-fp32' : 'kokoro-82m-q8'; } catch { return 'kokoro-82m-q8'; } };
/** The shared local voice engine (also used by Video Outreach voiceovers). */
export function getLocalVoiceEngine() { return getEngine(); }
function getEngine() {
  const want = modelIdForMode();
  if (engineModel !== want) { enginePromise = null; engineModel = want; }
  enginePromise ??= (async () => {
    const [{ LocalVoiceEngine }, { idbStore }, { getAudioModelManager }] = await Promise.all([
      import('../../../features/personalization/shared/personalization/localAI/voice/LocalVoiceEngine'),
      import('../../../features/personalization/shared/personalization/localAI/voice/voiceCache'),
      import('../../../cinegen/lib/local-ai/audio-runtime'),
    ]);
    const manager = getAudioModelManager();
    kokoroClient.manager = manager; kokoroClient.modelId = want;
    return new LocalVoiceEngine({ manager, cache: idbStore(), modelId: want });
  })().catch((e) => { enginePromise = null; throw e; });
  return enginePromise;
}

const defaultConfirm = ({ sizeMB }) => (typeof globalThis.confirm === 'function'
  ? globalThis.confirm(`Local voices need a one-time ${sizeMB} MB download (Kokoro voice model, Apache-2.0) to this browser. The text you type stays on your device. Download now?`)
  : false);

/**
 * @param {{ text: string, voice?: string, speed?: number }} request  already-resolved text (Smart Speech resolves tokens before this)
 * @returns {Promise<string>} a blob: URL of a WAV (callers copy it to storage with persistAudio, like any provider's result)
 */
export async function generateLocalSpeech(request, { signal, confirmDownload = defaultConfirm, exec } = {}) {
  const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });
  if (signal?.aborted) throw abort();
  // A Japanese / Mandarin voice needs its text front end (dictionary); any other non-English voice needs the eSpeak NG phonemizer (24 MB). Asked first: nothing is fetched until the person agrees.
  const confirm = confirmDownload === defaultConfirm ? undefined : confirmDownload;
  const jaZh = kokoroJaZhLang(request.voice);
  if (jaZh) await (await import('./kokoroJaZh.js')).ensureJaZhConsent(jaZh, { confirmDownload: confirm });
  else if (kokoroLanguageOf(request.voice) !== 'en') {
    espeakVoiceFor(request.voice);
    await ensurePhonemizerConsent({ confirmDownload: confirm });
  }
  const engine = await getEngine();
  if (!engine.modelState().consent && !(await confirmDownload({ sizeMB: kokoroClient.modelId === 'kokoro-82m-fp32' ? 326 : LOCAL_MODEL_MB }))) {
    throw Object.assign(new Error('The voice model was not downloaded. Pick another voice provider or try again.'), { name: 'AbortError' });
  }
  const onAbort = () => engine.cancelAll();
  signal?.addEventListener('abort', onAbort, { once: true });
  const { heavyGate } = await import('../ml/heavyGate.js');
  const releaseSeat = await heavyGate.acquire(kokoroClient);
  try {
    // exec ('webgpu' | 'wasm'): the mode the person chose. The model manager loads exactly that mode or reports why it cannot; it is never swapped.
    await engine.prepare(exec ? { device: exec } : {});
    const ran = engine.modelState().device;
    if (exec && ran && ran !== exec) throw new Error(`The voice was asked to run on ${exec.toUpperCase()} but ran on ${ran.toUpperCase()}. Nothing was added; choose Automatic or the other mode yourself.`);
    const out = await engine.synthesize({ script: String(request.text || ''), profile: null, voice: request.voice, speed: request.speed, pronunciations: parsePronunciations(request.pronunciation) });
    return URL.createObjectURL(engine.toWav(out));
  } catch (e) {
    if (e?.code === 'cancelled') throw abort();
    throw e;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    releaseSeat();
  }
}
