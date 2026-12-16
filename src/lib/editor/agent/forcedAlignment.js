/**
 * Main-thread side of forced alignment (see ctcAlignCore.js): is the model for this language already in the browser, and run it.
 * It never downloads on its own: `forcedTimingFor` asks through `confirmDownload` (model name and size) and returns null when declined.
 */
import { ctcModelFor, ctcCacheName, ctcFileUrl } from './ctcAlignCore.js';

export async function ctcModelCached(language) {
  const m = ctcModelFor(language);
  if (!m || typeof caches === 'undefined') return false;
  try { const c = await caches.open(ctcCacheName(m)); const u = ctcFileUrl(m, m.file); return !!((await c.match(u)) || (await c.match(`${u}?part=done`))); } catch { return false; }
}

async function defaultRun() { return (await import('../ml/mlClient.js')).runCtcAlignTask; }

/**
 * @param {{ samples: Float32Array, sampleRate: number, script: string, language: string }} audio
 * @param {{ confirmDownload?: (info: { sizeMB: number, model: string, license: string }) => Promise<boolean>|boolean, signal?: AbortSignal, run?: Function, onProgress?: Function, cached?: boolean }} [opts]
 * @returns {Promise<null | { source: 'forced', words: Array<{ word: string, startSec: number, endSec: number, confidence: number, aligned: boolean }>, confidence: number, aligned: number, total: number, notes: string[], model: string, ms: number }>}
 *   null when the language has no model or the person declined the download
 */
export async function forcedTimingFor({ samples, sampleRate, script, language }, { confirmDownload, signal, run, onProgress, cached } = {}) {
  const m = ctcModelFor(language);
  if (!m) return null;
  const have = cached ?? await ctcModelCached(language);
  if (!have) {
    if (!confirmDownload || !(await confirmDownload({ sizeMB: m.sizeMB, model: m.label, license: m.license }))) return null;
  }
  const go = run ?? await defaultRun();
  // a copy: the worker gets the buffer, the caller keeps its samples
  const copy = Float32Array.from(samples);
  return go('align', { language, script, samples: copy, sampleRate }, { signal, onProgress, transfer: [copy.buffer] });
}
