// src/lib/outreach/modelRecovery.js
//
// Recovery for an interrupted model download (checklist sections 14 and 24). Transformers.js keeps each model FILE in the browser's
// Cache API only once it has been fully read, so an interrupted download never leaves a half file behind: the files already stored
// are kept, and downloading again carries on with the files still missing (a file that was part way is fetched again from its start).
// What was missing is knowing that a download did not finish. This remembers it, per model, so the studio can say so, offer to carry on
// or start over, and give plain reasons when the download fails. Nothing here downloads anything. Progress, cancel, the storage line and
// delete-cached-models already exist in modelManager.js and the captions flow.
import { browserStorage } from './safeStorage.js';
import { WHISPER_MODELS } from '../captionStudio/transcribeClient.js';
import { checkRoom, isQuotaError, sizeText } from './storageGuard.js';

const key = (id) => `outreach-model-download:${id}`;
const active = new Set(); // downloads running in THIS page (never reported as interrupted)

/** Roughly how many bytes a model needs, read from its label ("≈ 80 MB"); the first (browser) figure when two are given. */
export function modelBytes(id) {
  const label = (WHISPER_MODELS.find(([k]) => k === id) || [])[1] || '';
  const mb = Number((/(\d+(?:\.\d+)?)\s*MB/i.exec(label) || [])[1]);
  return Number.isFinite(mb) && mb > 0 ? mb * 1e6 : 150e6;
}

/** Is there room for this model? (twice its size, because it is written once as downloaded and once into the cache) */
export async function checkRoomForModel(id, { nav } = {}) {
  const need = modelBytes(id) * 2;
  const r = await checkRoom({ needBytes: need, ...(nav ? { nav } : {}) });
  return r.ok ? r : { ...r, text: `There is not enough storage left to download this speech model. ${r.text}` };
}

const read = (id, storage) => { try { const v = JSON.parse(storage?.getItem(key(id)) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; } };
const write = (id, v, storage) => { try { storage?.setItem(key(id), JSON.stringify(v)); return true; } catch { return false; } };
const clear = (id, storage) => { try { storage?.removeItem(key(id)); } catch { /* ignore */ } };

/**
 * Follows one model's download from its progress messages. It marks the download as started when the first "download" progress arrives,
 * as finished when the work moves on to the next stage (or finish() is called), and as stopped (cancelled or failed) otherwise.
 */
export function downloadTracker(id, { storage = browserStorage(), now = Date.now } = {}) {
  let started = false; let done = false;
  const begin = () => { if (started) return; started = true; active.add(id); write(id, { state: 'downloading', startedAt: now() }, storage); };
  const end = () => { active.delete(id); };
  return {
    onProgress(p) {
      if (done) return;
      if (p?.stage === 'download') { begin(); return; }
      if (started) { done = true; clear(id, storage); end(); }
    },
    /** The work finished: the files are all stored. */
    finish() { if (!done) { done = true; if (started) clear(id, storage); end(); } },
    /** Stopped before the download finished. Only counts when a download had actually started. */
    stop(err) {
      end();
      if (!started || done) return;
      const reason = err?.name === 'AbortError' ? 'cancelled' : 'failed';
      write(id, { state: 'stopped', reason, startedAt: read(id, storage)?.startedAt ?? now(), stoppedAt: now(), message: String(err?.message || '').slice(0, 200) }, storage);
      // Settled: no longer downloading, and a later progress message must not wipe the stopped marker.
      done = true;
    },
    get started() { return started; },
    /** A download is under way (started, and the work has not moved on). */
    get downloading() { return started && !done; },
  };
}

/**
 * Models whose last download did not finish, with what is still stored of them.
 * A marker left by an earlier page that was closed or crashed mid-download counts as interrupted; one from this page's running download does not.
 * @returns {{ id:string, label:string, reason:'cancelled'|'failed'|'interrupted', startedAt:number, files:number, text:string }[]}
 */
export function interruptedDownloads({ storage = browserStorage(), files = {} } = {}) {
  return WHISPER_MODELS.flatMap(([id, label]) => {
    const m = read(id, storage);
    if (!m || active.has(id)) return [];
    const reason = m.state === 'stopped' ? (m.reason === 'cancelled' ? 'cancelled' : 'failed') : 'interrupted';
    const n = files[id] || 0;
    const why = reason === 'cancelled' ? 'was cancelled' : reason === 'failed' ? 'failed' : 'was interrupted (the page was closed or reloaded)';
    return [{ id, label, reason, startedAt: Number(m.startedAt) || 0, files: n, text: `The download of ${label} ${why} before it finished.${n ? ` ${n} file${n === 1 ? '' : 's'} already stored ${n === 1 ? 'is' : 'are'} kept.` : ''} Make captions again to carry on, or start over to remove what was stored.` }];
  });
}

/** After the model was removed or finished by other means. */
export const forgetDownload = (id, { storage = browserStorage() } = {}) => { clear(id, storage); active.delete(id); };

/** Plain words for a download that failed. */
export function describeDownloadError(err, { online = globalThis.navigator?.onLine } = {}) {
  if (isQuotaError(err)) return 'The speech model could not be saved because this browser is out of storage. Free some space, then try again. What was already stored is kept.';
  if (online === false) return 'You appear to be offline, so the speech model could not be downloaded. Connect, then make captions again: it carries on with the files still missing.';
  const m = String(err?.message || (typeof err === 'string' ? err : '') || '');
  if (/failed to fetch|network|load failed|fetch|timeout|timed out|ECONN|ERR_/i.test(m)) return 'The connection dropped while the speech model was downloading. Make captions again: it carries on with the files still missing.';
  return m || 'The speech model could not be downloaded.';
}
export { sizeText };
