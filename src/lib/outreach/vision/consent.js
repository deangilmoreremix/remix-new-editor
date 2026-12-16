// src/lib/outreach/vision/consent.js
//
// The studio asks before it downloads a vision model, once per model, the same way it asks for the speech model.
// "Yes" is remembered in this browser; "no" downloads nothing and the check simply does not run.
import { modelList, downloadDetails, totalMb } from './models.js';

const keyOf = (k) => `outreach-vision-consent:${k}`;
const get = (storage, k) => { try { return storage?.getItem(keyOf(k)) === '1'; } catch { return false; } };
const set = (storage, k) => { try { storage?.setItem(keyOf(k), '1'); } catch { /* private window: asked again next time */ } };

/** The models in `keys` that this browser has not agreed to download yet. */
export function pendingModels(keys, storage = globalThis.localStorage) {
  return modelList(keys).filter((m) => !get(storage, m.key));
}

/**
 * Make sure the person agreed to download every model in `keys`, asking once for the ones not agreed yet.
 * @param {string[]} keys
 * @param {{ ask:(q:{ title:string, message:string, details:string[], keys:string[], mb:number })=>Promise<boolean>, storage?:Storage }} o
 * @throws {Error} name 'AbortError' when the person says no
 */
export async function ensureVisionConsent(keys, { ask, storage = globalThis.localStorage } = {}) {
  const pending = pendingModels(keys, storage);
  if (!pending.length) return;
  const ok = ask ? await ask({
    title: 'Download the video check models?',
    message: 'These checks run on this computer, so your video is not uploaded. The first time, your browser downloads the models once and then keeps them.',
    details: downloadDetails(pending.map((m) => m.key)),
    keys: pending.map((m) => m.key),
    mb: totalMb(pending.map((m) => m.key)),
  }) : false;
  if (!ok) throw Object.assign(new Error('Model download declined'), { name: 'AbortError' });
  for (const m of pending) set(storage, m.key);
}
