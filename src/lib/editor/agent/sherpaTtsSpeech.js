/**
 * Free Sherpa-ONNX voices for Smart Speech ("Sherpa-ONNX voices (free, in your browser)"): Kokoro multi-language voices through the
 * sherpa-onnx WebAssembly engine, plus a Piper voice that runs through the same engine. The person is asked before anything
 * downloads (the size shown is exactly what is fetched: the model's shared files the first time, then each language's own files);
 * the text stays on the device. It never falls back to a paid provider or to another voice.
 */
import { sherpaTtsModel, sherpaTtsProfile, sharedBytes, profileBytes, filesFor, engineConfig, SHERPA_TTS_RUNTIME } from './sherpaTtsModels.js';
import { sherpaVoiceInfo, sherpaConsentKeys } from './sherpaTtsVoices.js';

const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });
const defaultConfirm = ({ sizeMB, label, license }) => (typeof globalThis.confirm === 'function'
  ? globalThis.confirm(`${label} needs a one-time ${sizeMB} MB download (${license}) to this browser, then it works offline. The text you type stays on your device. Download now?`)
  : false);

/** Absolute URL of the engine folder (the worker cannot resolve relative paths against the page). */
export function sherpaTtsBase(loc = globalThis.location) {
  const root = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  return new URL(`${root}${SHERPA_TTS_RUNTIME.base}`, loc?.href || 'http://localhost/').href;
}

const flag = (storage, key) => { try { return storage?.getItem(key) === '1'; } catch { return false; } };

/**
 * What would be downloaded for this voice, given what the person already agreed to: `needMB` is 0 when nothing new is needed.
 * @returns {{ model, profile, files, needMB, label }}
 */
export function sherpaDownloadPlan(voice, storage = globalThis.localStorage) {
  const v = sherpaVoiceInfo(voice);
  if (!v) throw new Error(`"${voice}" is not a Sherpa-ONNX voice. Pick a voice from the list.`);
  const model = sherpaTtsModel(v.model); const profile = sherpaTtsProfile(v.model, v.profile);
  const k = sherpaConsentKeys(voice);
  const haveShared = flag(storage, k.shared); const haveProfile = flag(storage, k.profile);
  const needBytes = (haveShared ? 0 : sharedBytes(model)) + (haveProfile ? 0 : profileBytes(profile));
  const needMB = needBytes ? Math.max(1, Math.round(needBytes / 1e6)) : 0;
  return { info: v, model, profile, files: filesFor(model, profile), needMB, keys: k, label: `${model.label}, ${profile.label}` };
}

let lastEngine = '';
let idleTimer = null;
/** The engine holds about 650 MB; give it back when the voice has been idle (the model files stay in the browser cache, so the next line reloads in a few seconds). */
export const SHERPA_IDLE_MS = 20000;

/** @returns {Promise<string>} a blob: URL of a WAV */
export async function generateSherpaSpeech(request, { signal, confirmDownload = defaultConfirm, storage = globalThis.localStorage, run, restart, onProgress, base } = {}) {
  if (signal?.aborted) throw abort();
  clearTimeout(idleTimer);
  const voice = String(request.voice || '');
  if (!voice) throw new Error('Pick a Sherpa-ONNX voice first.');
  const plan = sherpaDownloadPlan(voice, storage);
  const text = String(request.text || '').trim();
  if (!text) throw new Error('Type some text first.');
  if (plan.needMB > 0 && !(await confirmDownload({ sizeMB: plan.needMB, label: plan.label, license: plan.model.license, voice }))) {
    throw Object.assign(new Error('The voice was not downloaded. Pick another voice provider or try again.'), { name: 'AbortError' });
  }
  const ml = run && restart ? null : await import('../ml/mlClient.js');
  const go = run ?? ml.runSherpaTtsTask;
  // the engine can phonemise one language per start (espeak-ng is initialised once): a different language or model gets a fresh worker
  const engine = `${plan.model.id}:${plan.profile.id}`;
  if (lastEngine && lastEngine !== engine) (restart ?? (() => ml.sherpaTtsWorkerClient.terminate()))();
  const out = await go('speak', {
    base: base ?? sherpaTtsBase(), model: { id: plan.model.id }, profile: { id: plan.profile.id }, files: plan.files.map(({ url, name, size }) => ({ url, name, size })),
    config: engineConfig(plan.model, plan.profile), sid: plan.info.sid, text, speed: Number(request.speed) > 0 ? Number(request.speed) : 1,
  }, { signal, onProgress });
  lastEngine = engine;
  if (ml) idleTimer = setTimeout(() => { lastEngine = ''; try { ml.sherpaTtsWorkerClient.terminate(); } catch { /* already stopped */ } }, SHERPA_IDLE_MS);
  if (!out?.wav) throw new Error('The voice returned no audio. Try different text or another voice.');
  try { storage?.setItem(plan.keys.shared, '1'); storage?.setItem(plan.keys.profile, '1'); } catch { /* storage blocked */ }
  return URL.createObjectURL(out.wav);
}
