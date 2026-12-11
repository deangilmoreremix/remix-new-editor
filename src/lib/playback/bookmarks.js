/**
 * Local bookmarks and resume position. Per signed-in user, per video.
 * Videos are keyed by a short hash of origin+path (no query string, so signed
 * tokens are never stored) or an app-provided stable id. No URL, credential or
 * media is ever written to storage.
 */
import { clamp } from './playbackCore.js';

const PREFIX = 'sv.playback.marks.v1';
const MAX_VIDEOS = 200;
const MAX_BOOKMARKS = 100;
const LABEL_MAX = 60;
const keyFor = (userId) => `${PREFIX}:${userId || 'anon'}`;
const store = (s) => { try { return s || globalThis.localStorage || null; } catch { return null; } };

/** FNV-1a hash of origin+pathname. Not reversible to a usable URL. */
export function mediaKeyFromUrl(url, base = 'https://local.invalid/') {
  let text;
  try { const u = new URL(url, base); text = u.origin + u.pathname; } catch { text = String(url || ''); }
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `m${h.toString(36)}`;
}

const cleanLabel = (label) => [...String(label ?? '')].filter((c) => c.charCodeAt(0) >= 32 && c !== '<' && c !== '>').join('').trim().slice(0, LABEL_MAX);

function readAll(userId, storage) {
  try { const v = JSON.parse(store(storage)?.getItem(keyFor(userId)) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
function writeAll(userId, all, storage) {
  const keys = Object.keys(all);
  if (keys.length > MAX_VIDEOS) { // forget the least recently used videos
    keys.sort((a, b) => (all[a].at || 0) - (all[b].at || 0)).slice(0, keys.length - MAX_VIDEOS).forEach((k) => delete all[k]);
  }
  try { store(storage)?.setItem(keyFor(userId), JSON.stringify(all)); } catch { /* quota/private mode: convenience only */ }
}

const sanitizeEntry = (e) => ({
  bookmarks: (Array.isArray(e?.bookmarks) ? e.bookmarks : [])
    .filter((b) => b && Number.isFinite(b.t) && b.t >= 0 && typeof b.id === 'string')
    .map((b) => ({ id: b.id.slice(0, 24), t: b.t, label: cleanLabel(b.label) }))
    .sort((a, b) => a.t - b.t).slice(0, MAX_BOOKMARKS),
  resume: e?.resume && Number.isFinite(e.resume.t) && Number.isFinite(e.resume.d) ? { t: e.resume.t, d: e.resume.d } : null,
  at: Number.isFinite(e?.at) ? e.at : 0,
});

export function loadMarks(userId, mediaKey, storage) {
  return sanitizeEntry(readAll(userId, storage)[mediaKey]);
}

function update(userId, mediaKey, storage, fn) {
  const all = readAll(userId, storage);
  const next = fn(sanitizeEntry(all[mediaKey]));
  all[mediaKey] = { ...next, at: Date.now() };
  writeAll(userId, all, storage);
  return sanitizeEntry(all[mediaKey]);
}

let counter = 0;
const newId = () => `b${Date.now().toString(36)}${(counter += 1).toString(36)}`;

export function addBookmark(userId, mediaKey, t, label = '', storage) {
  const time = Math.max(0, Math.round(t * 10) / 10);
  return update(userId, mediaKey, storage, (e) => {
    if (e.bookmarks.some((b) => Math.abs(b.t - time) < 0.5)) return e; // one marker per moment
    return { ...e, bookmarks: [...e.bookmarks, { id: newId(), t: time, label: cleanLabel(label) }] };
  });
}
export const renameBookmark = (userId, mediaKey, id, label, storage) =>
  update(userId, mediaKey, storage, (e) => ({ ...e, bookmarks: e.bookmarks.map((b) => (b.id === id ? { ...b, label: cleanLabel(label) } : b)) }));
export const deleteBookmark = (userId, mediaKey, id, storage) =>
  update(userId, mediaKey, storage, (e) => ({ ...e, bookmarks: e.bookmarks.filter((b) => b.id !== id) }));

/** Remember where the viewer stopped. Near the very start or end there is nothing worth resuming. */
export function saveResume(userId, mediaKey, t, duration, storage) {
  if (!Number.isFinite(t) || !Number.isFinite(duration) || duration <= 0) return;
  update(userId, mediaKey, storage, (e) => ({ ...e, resume: shouldOfferResume(t, duration) ? { t: Math.floor(t), d: Math.floor(duration) } : null }));
}
export const clearResume = (userId, mediaKey, storage) => update(userId, mediaKey, storage, (e) => ({ ...e, resume: null }));

export function shouldOfferResume(t, duration) {
  if (!Number.isFinite(t) || !Number.isFinite(duration) || duration <= 0) return false;
  return t >= 5 && t <= duration - 10;
}

/** Marker positions as 0..100 percentages for the timeline. */
export const markerPercents = (bookmarks, duration) =>
  duration > 0 ? bookmarks.map((b) => ({ ...b, pct: clamp((b.t / duration) * 100, 0, 100) })) : [];

export function clearAllHistory(userId, storage) {
  try { store(storage)?.removeItem(keyFor(userId)); } catch { /* ignore */ }
}
