// src/lib/outreach/storageGuard.js
//
// Checklist section 24, "insufficient storage": ask the browser how much room is left BEFORE saving something big, and say so in plain
// words (and stop) instead of failing silently half way. The numbers are the browser's own estimate (navigator.storage.estimate()),
// which is approximate; when the browser gives none, saving is allowed (we never block on a guess).

const MB = 1e6;
export const MIN_START_BYTES = 100 * MB; // below this free space a recording is not started
export const WARN_START_BYTES = 500 * MB; // below this the recording starts, with a warning
export const JOURNAL_RESERVE_BYTES = 50 * MB; // kept free while a recording is being copied for recovery

export const sizeText = (bytes) => {
  const n = Math.max(0, Number(bytes) || 0);
  return n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / MB))} MB`;
};

/**
 * @returns {Promise<{ known:boolean, free:number, usage:number, quota:number }>} known=false when the browser gives no estimate
 */
export async function freeSpace({ nav = globalThis.navigator } = {}) {
  try {
    const est = await nav?.storage?.estimate?.();
    const usage = Number(est?.usage);
    const quota = Number(est?.quota);
    if (!Number.isFinite(usage) || !Number.isFinite(quota) || quota <= 0 || usage < 0) return { known: false, free: Infinity, usage: 0, quota: 0 };
    return { known: true, free: Math.max(0, quota - usage), usage, quota };
  } catch { return { known: false, free: Infinity, usage: 0, quota: 0 }; }
}

/**
 * Is there room to save `needBytes` more (and keep `reserve` free)?
 * @returns {Promise<{ ok:boolean, known:boolean, free:number, need:number, text:string }>}
 */
export async function checkRoom({ needBytes = 0, reserve = 0, nav = globalThis.navigator } = {}) {
  const need = Math.max(0, Number(needBytes) || 0) + Math.max(0, Number(reserve) || 0);
  const s = await freeSpace({ nav });
  if (!s.known) return { ok: true, known: false, free: Infinity, need, text: '' };
  const ok = s.free >= need;
  return {
    ok, known: true, free: s.free, need,
    text: ok ? '' : `This browser has about ${sizeText(s.free)} of storage left and this needs about ${sizeText(need)}. Free some space (delete old downloaded models or other saved files, or clear other sites\u2019 data) and try again.`,
  };
}

/**
 * Before a recording starts: blocked when almost nothing is left, a warning when it is getting low.
 * @returns {Promise<{ allow:boolean, warn:string, text:string }>}
 */
export async function checkBeforeRecording({ nav = globalThis.navigator } = {}) {
  const s = await freeSpace({ nav });
  if (!s.known) return { allow: true, warn: '', text: '' };
  if (s.free < MIN_START_BYTES) return { allow: false, warn: '', text: `Recording was not started: this browser has only about ${sizeText(s.free)} of storage left, and a recording needs room to be kept safe. Free some space (delete downloaded models under \u201cSpeech model on this device\u201d, or other saved files) and try again.` };
  if (s.free < WARN_START_BYTES) return { allow: true, warn: `Storage is getting low (about ${sizeText(s.free)} left). A long recording may be stopped early to keep what is already recorded.`, text: '' };
  return { allow: true, warn: '', text: '' };
}

/** True for the errors browsers raise when storage is full. */
export const isQuotaError = (err) => !!err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014 || /quota|no space|disk full|storage is full/i.test(String(err.message || '')));
