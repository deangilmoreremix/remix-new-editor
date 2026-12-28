// src/lib/outreach/recordingRecovery.js
//
// Recovery for an interrupted recording (checklist sections 14 and 24). While a take is being recorded, every piece MediaRecorder
// hands over (a few seconds each) is also kept in this browser's IndexedDB, through the same idb-keyval the draft backup uses. After a
// refresh, a crash or a closed tab the studio finds the pieces, says how long and how big the recording is, and lets the person recover
// it or throw it away. LOCAL ONLY: nothing here is uploaded. The journal for a take is deleted when the take has been used or discarded.
//
// A take is a "group": one journal per source (webcam, display, audio) that started together. Recovery returns the main file of the
// group (camera, else screen, else audio); the other tracks are dropped with it.
import { checkRoom, isQuotaError, JOURNAL_RESERVE_BYTES } from './storageGuard.js';

export const NS = 'smartvideo-rec-journal-v1';
export const LIVE_WITHIN_MS = 15_000; // a take that received a piece this recently is probably still being recorded (maybe in another tab)
export const JOURNAL_SLICE_MS = 3000; // pieces are handed over this often while a journal is kept (shorter = less lost in a crash)
const metaKey = (id) => `${NS}:meta:${id}`;
const chunkKey = (id, n) => `${NS}:chunk:${id}:${n}`;
const META_PREFIX = `${NS}:meta:`;
const MAIN_ORDER = ['webcam', 'display', 'audio'];
const SESSION_LOCK = 'smartvideo-recording-session';
const RECOVER_LOCK = 'smartvideo-recover:';

/**
 * One recording at a time across every tab of this site (Web Locks). Resolves to { ok: true, release } when this tab may record,
 * or { ok: false } when another tab holds the lock. Without Web Locks every tab is allowed: the browser cannot tell.
 */
export async function acquireRecordingSession({ locks = globalThis.navigator?.locks } = {}) {
  if (!locks?.request) return { ok: true, release() {} };
  return new Promise((resolve) => {
    let release = () => {};
    const held = new Promise((r) => { release = r; });
    try {
      locks.request(SESSION_LOCK, { ifAvailable: true }, (lock) => {
        if (!lock) { resolve({ ok: false, release() {} }); return undefined; }
        resolve({ ok: true, release: () => release() });
        return held;
      }).catch(() => resolve({ ok: true, release() {} }));
    } catch { resolve({ ok: true, release() {} }); }
  });
}

/** Claim one unfinished take for recovery or deletion, so two tabs (or a double click) cannot both act on it. Returns a release function, or null when someone else has it. */
export async function claimRecovery(id, { locks = globalThis.navigator?.locks } = {}) {
  if (!locks?.request) return () => {};
  return new Promise((resolve) => {
    let release = () => {};
    const held = new Promise((r) => { release = r; });
    try {
      locks.request(RECOVER_LOCK + id, { ifAvailable: true }, (lock) => {
        if (!lock) { resolve(null); return undefined; }
        resolve(() => release());
        return held;
      }).catch(() => resolve(() => {}));
    } catch { resolve(() => {}); }
  });
}

/**
 * Run `action` on an unfinished take while this window alone holds its claim (Recover and Discard both go through this, so two tabs or a
 * double click cannot both act on one take). Resolves to { status: 'busy' } when another window holds the claim, { status: 'gone' } when
 * the take was already recovered or deleted meanwhile (checked after the claim, so a window that listed it earlier does not act on stale
 * pieces), else { status: 'done', value }. The claim is released even when the action throws.
 */
export async function withRecoveryClaim(group, action, { store = defaultStore(), locks = globalThis.navigator?.locks, scope = 'outreach' } = {}) {
  const release = await claimRecovery(`take${group?.startedAt}`, { locks });
  if (!release) return { status: 'busy' };
  try {
    const left = await listUnfinished({ store, scope, liveWithinMs: 0 });
    if (!left.some((g) => g.startedAt === group?.startedAt)) return { status: 'gone' };
    return { status: 'done', value: await action() };
  } finally { release(); }
}

/**
 * Save what has been recorded so far when the page is hidden, frozen or closed, or when something throws: `fn` is called on each.
 * Returns a function that removes the listeners.
 */
export function onCheckpointEvents(fn, target = globalThis.window) {
  if (!target?.addEventListener) return () => {};
  const hidden = () => { if (target.document?.visibilityState === 'hidden') fn(); };
  const events = [['pagehide', fn], ['error', fn], ['unhandledrejection', fn]];
  events.forEach(([e, h]) => target.addEventListener(e, h));
  // `freeze` (Page Lifecycle) is fired on the Document and does not bubble to the window, so it is listened for on the document.
  target.document?.addEventListener?.('visibilitychange', hidden);
  target.document?.addEventListener?.('freeze', fn);
  return () => { events.forEach(([e, h]) => target.removeEventListener(e, h)); target.document?.removeEventListener?.('visibilitychange', hidden); target.document?.removeEventListener?.('freeze', fn); };
}

/** The browser's IndexedDB through idb-keyval (the same helper the draft backup uses). Tests pass their own store. */
export const defaultStore = () => ({
  async get(k) { return (await import('idb-keyval')).get(k); },
  async set(k, v) { return (await import('idb-keyval')).set(k, v); },
  async del(k) { return (await import('idb-keyval')).del(k); },
  async keys() { return (await import('idb-keyval')).keys(); },
});

const validMeta = (m) => !!m && typeof m === 'object' && typeof m.id === 'string' && Number.isFinite(m.startedAt) && Number.isInteger(m.chunks) && m.chunks >= 0;

/**
 * Start keeping the pieces of one recorded file.
 * onProblem({ kind: 'low-storage' | 'write-failed', text }) is called once, and the journal stops writing (the recording itself goes on).
 */
export async function openJournal({ id, prefix, mimeType, startedAt, store = defaultStore(), nav = globalThis.navigator, now = Date.now, onProblem, scope = 'outreach' } = {}) {
  let chunks = 0; let bytes = 0; let lastChunkAt = startedAt; let stopped = false; let problem = null; let chain = Promise.resolve();
  const fail = (kind, text) => { if (problem) return; problem = { kind, text }; stopped = true; try { onProblem?.(problem); } catch { /* the listener is not ours */ } };
  const meta = () => ({ id, scope, prefix, mimeType, startedAt, lastChunkAt, chunks, bytes, complete: false });
  try { await store.set(metaKey(id), meta()); } catch (err) { fail(isQuotaError(err) ? 'low-storage' : 'write-failed', 'Your recording is not being copied for recovery (this browser would not store it).'); }
  const append = (blob) => {
    chain = chain.then(async () => {
      if (stopped || !blob?.size) return false;
      const room = await checkRoom({ needBytes: blob.size * 2, reserve: JOURNAL_RESERVE_BYTES, nav });
      if (!room.ok) { fail('low-storage', 'This browser is running out of storage, so the recording was stopped to keep what is already saved.'); return false; }
      try {
        await store.set(chunkKey(id, chunks), blob);
        chunks += 1; bytes += blob.size; lastChunkAt = now();
        await store.set(metaKey(id), meta());
        return true;
      } catch (err) {
        if (isQuotaError(err)) fail('low-storage', 'This browser ran out of storage, so the recording was stopped to keep what is already saved.');
        else fail('write-failed', 'A piece of the recording could not be kept for recovery.');
        return false;
      }
    });
    return chain;
  };
  return {
    id, append,
    get problem() { return problem; },
    get chunks() { return chunks; },
    /** Delete this file's pieces (the take was used or thrown away). */
    discard: async () => { await chain.catch(() => {}); stopped = true; await discardJournal(id, { store, chunks: Math.max(chunks, 0) }); },
  };
}

/** Delete one journal (its pieces and its record). Never throws. */
export async function discardJournal(id, { store = defaultStore(), chunks } = {}) {
  try {
    let n = chunks;
    if (!Number.isInteger(n)) { const m = await store.get(metaKey(id)); n = validMeta(m) ? m.chunks : 0; }
    // One extra, in case a piece was stored just before its record was updated.
    for (let i = 0; i <= n; i += 1) await store.del(chunkKey(id, i));
    await store.del(metaKey(id));
    return true;
  } catch { return false; }
}

const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const sizeOf = (bytes) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(0.1, Math.round(bytes / 1e5) / 10)} MB`);

/**
 * Recordings that were started but never used or thrown away, newest first. Records with nothing in them are cleaned away.
 * `live` is true for a take that was written to a moment ago: it is probably still being recorded, so it is not offered yet.
 * @returns {Promise<{ live:boolean, startedAt:number, ids:string[], tracks:object[], main:object, kind:'camera'|'screen'|'audio', durationMs:number, bytes:number, text:string }[]>}
 */
export async function listUnfinished({ store = defaultStore(), scope = 'outreach', now = Date.now(), liveWithinMs = LIVE_WITHIN_MS } = {}) {
  let keys = [];
  try { keys = (await store.keys()).filter((k) => typeof k === 'string' && k.startsWith(META_PREFIX)); } catch { return []; }
  const metas = [];
  for (const k of keys) {
    let m = null;
    try { m = await store.get(k); } catch { m = null; }
    if (!validMeta(m) || m.scope !== scope) continue;
    if (m.complete || m.chunks === 0) { await discardJournal(m.id, { store, chunks: m.chunks }); continue; }
    metas.push(m);
  }
  const byStart = new Map();
  for (const m of metas) byStart.set(m.startedAt, [...(byStart.get(m.startedAt) || []), m]);
  return [...byStart.entries()].sort((a, b) => b[0] - a[0]).map(([startedAt, tracks]) => {
    const main = [...tracks].sort((a, b) => MAIN_ORDER.indexOf(a.prefix) - MAIN_ORDER.indexOf(b.prefix))[0];
    // A take recorded as Screen + Camera has a webcam file and a display file with the same start: it is offered, and recovered, as that combined recording.
    const both = tracks.some((t) => t.prefix === 'webcam') && tracks.some((t) => t.prefix === 'display');
    const kind = both ? 'both' : main.prefix === 'webcam' ? 'camera' : main.prefix === 'display' ? 'screen' : 'audio';
    const durationMs = Math.max(0, Math.max(...tracks.map((t) => t.lastChunkAt || startedAt)) - startedAt);
    const bytes = main.bytes || 0;
    const live = tracks.some((t) => now - (t.lastChunkAt || startedAt) < liveWithinMs);
    return { live, startedAt, ids: tracks.map((t) => t.id), tracks, main, kind, durationMs, bytes, text: `${kind === 'audio' ? 'Audio' : kind === 'screen' ? 'Screen' : kind === 'both' ? 'Screen + camera' : 'Camera'} recording from ${new Date(startedAt).toLocaleString()}: about ${clock(durationMs)} long, ${sizeOf(bytes)}.` };
  });
}

/**
 * Recover a Screen + Camera take the way it was meant to come back: the screen with the camera in its window, as one video.
 * `compose({ screen, camera, seconds })` is the same renderer a live take uses (composeBoth). When a file cannot be read in full, or the
 * renderer fails, the camera file (it carries the microphone) is returned on its own with a `note` saying so; the pieces are never deleted here.
 * @returns {Promise<{ blob:Blob, chunks:number, expected:number, truncated:boolean, combined:boolean, note:string }>}
 */
export async function recoverCombined(group, { store = defaultStore(), compose } = {}) {
  const track = (prefix) => (group?.tracks || []).find((t) => t.prefix === prefix);
  const camMeta = track('webcam'); const scrMeta = track('display');
  if (!camMeta || !scrMeta || typeof compose !== 'function') return { ...(await recoverRecording(group, { store })), combined: false, note: '' };
  const cam = await recoverRecording(camMeta, { store });
  let scr = null;
  try { scr = await recoverRecording(scrMeta, { store }); } catch { scr = null; }
  const seconds = Math.max(1, Math.round((group.durationMs || 0) / 1000));
  if (!scr) return { ...cam, combined: false, note: 'The screen part of this recording could not be read, so the camera recording (with your voice) was recovered on its own.' };
  if (cam.truncated || scr.truncated) return { ...cam, combined: false, note: 'Part of this recording could not be read, so the camera recording (with your voice) was recovered on its own.' };
  try {
    const out = await compose({ screen: scr.blob, camera: cam.blob, seconds });
    // The composed file carries the camera's sound (the screen track has none of its own), so its type says nothing: the camera file does.
    return { blob: out.blob, chunks: cam.chunks, expected: cam.expected, truncated: false, combined: true, note: '', hasAudio: /opus|vorbis|mp4a|aac/i.test(cam.blob.type) };
  } catch (err) {
    return { ...cam, combined: false, note: `${err?.message || 'Screen and camera could not be combined.'} The camera recording (with your voice) was recovered on its own.` };
  }
}

/**
 * Put the saved pieces back together.
 * @returns {Promise<{ blob:Blob, chunks:number, expected:number, truncated:boolean }>} truncated=true when a piece in the middle is missing:
 *   only the part before the gap is returned (pieces after a gap would not play). Throws when nothing can be read.
 */
export async function recoverRecording(group, { store = defaultStore() } = {}) {
  const m = group?.main || group;
  if (!validMeta(m)) throw new Error('That recording could not be found.');
  const parts = [];
  for (let i = 0; i < m.chunks; i += 1) {
    let c = null;
    try { c = await store.get(chunkKey(m.id, i)); } catch { c = null; }
    if (!c || !c.size) break;
    parts.push(c);
  }
  if (!parts.length) throw new Error('The saved pieces of this recording could not be read. This browser may have cleared them.');
  return { blob: new Blob(parts, { type: m.mimeType || 'video/webm' }), chunks: parts.length, expected: m.chunks, truncated: parts.length < m.chunks };
}

/** Throw a whole take away (every file of the group). */
export async function discardGroup(group, { store = defaultStore() } = {}) {
  const results = await Promise.all((group?.tracks || []).map((t) => discardJournal(t.id, { store, chunks: t.chunks })));
  return results.every(Boolean);
}
