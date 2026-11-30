/**
 * Generation History — Unified save/load for AI-generated content.
 *
 * Saves completed generations to localStorage (immediate, offline-first; the studios read it directly) and, when
 * signed in, to the account's history in Supabase (public.smartvideo_generations via accountHistory.js), so
 * "videos you already made" follows the account to any browser and is never shown to the next person on a shared
 * one. The account write is fire-and-forget: if it fails, the localStorage copy keeps the entry and it is uploaded
 * with the browser copy next time.
 */

import { isSupabaseConfigured, getClerkUserId, supabase, primeSupabaseIdentity } from './supabase.js';
import { syncBrowserHistory, listAccount, deleteFromAccount, ensureBrowserOwner, backfillBrowserHistory, HISTORY_OWNER_KEY,
  markDeleted, readDeleted, retryDeletes, confirmDeletes } from './accountHistory.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_HISTORY = 100;

// Map studio component names to the DB CHECK-constraint values
const STUDIO_TYPE_MAP = {
  image: 'image',
  video: 'video',
  cinema: 'cinema',
  template: 'image',    // templates produce images
  effects: 'effects',
  character: 'character',
  edit: 'edit',
  upscale: 'upscale',
  storyboard: 'storyboard',
  commercial: 'commercial',
};

/** @param {string} studio */
function normalizeStudioType(studio) {
  return STUDIO_TYPE_MAP[studio] || 'image';
}

function getStorageKey(type) {
  return (type === 'video' || type === 'audio') ? 'video_history' : 'muapi_history';
}

const localStore = () => { try { return localStorage; } catch { return null; } };

// ---------------------------------------------------------------------------
// Internal: the signed-in account's history (accountHistory.js)
// ---------------------------------------------------------------------------

/** The signed-in Clerk id, or null when signed out or Supabase is not set up. */
function accountId() {
  return isSupabaseConfigured() ? getClerkUserId() : null;
}

/** Runs `fn(client)` with the caller's verified token on the shared client. */
async function withAccount(fn) {
  await primeSupabaseIdentity();
  return fn(supabase);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Save a completed generation to localStorage + Supabase.
 *
 * Writes to localStorage synchronously (so in-studio UI is immediate)
 * and fires the Supabase save asynchronously (fire-and-forget).
 *
 * @param {Object} data
 * @param {string} [data.studio]        Studio identifier ('image','video','cinema','effects','template')
 * @param {string} [data.type]          Content type ('image' | 'video')
 * @param {string} data.url             Output URL of the generated media
 * @param {string} [data.prompt]        Prompt used
 * @param {string} [data.model]         Model name
 * @param {Object} [data.parameters]    Extra generation params
 * @param {string} [data.timestamp]     ISO timestamp (defaults to now)
 * @param {string} [data.id]            Generation ID (defaults to timestamp-based)
 * @param {string} [data.request_id]    muapi.ai request ID (for webhook correlation)
 * @param {string} [data.thumbnail_url] Thumbnail URL (defaults to url)
 * @returns {Object}  The normalized entry that was saved
 */
export function saveGeneration(data) {
  if (!data || !data.url) {
    console.warn('[generationHistory] saveGeneration called without url — skipping');
    return null;
  }

  const {
    studio = 'image',
    type = normalizeStudioType(studio) === 'video' ? 'video' : 'image',
    url,
    prompt = '',
    model = '',
    parameters = {},
    timestamp = new Date().toISOString(),
    id,
    request_id,
    thumbnail_url,
    ...extra
  } = data;

  const entry = {
    id: id || Date.now().toString(),
    url,
    prompt,
    model,
    studio: normalizeStudioType(studio),
    type,
    timestamp,
    parameters,
    thumbnail_url: thumbnail_url || url,
    ...(request_id ? { request_id } : {}),
    ...extra,
  };

  // 1. localStorage — synchronous, immediate, offline-safe. A browser copy that belongs to another account is
  //    cleared first, so this entry never lands in someone else's list.
  const ownerId = accountId();
  const store = localStore();
  if (ownerId && store) ensureBrowserOwner(store, ownerId);
  const storageKey = getStorageKey(type);
  try {
    const history = JSON.parse(localStorage.getItem(storageKey) || '[]');
    history.unshift(entry);
    localStorage.setItem(storageKey, JSON.stringify(history.slice(0, MAX_HISTORY)));
  } catch (e) {
    // Ignore storage errors (private mode, quota exceeded, etc.)
  }

  // 2. The signed-in account's history — fire-and-forget. Uploads this entry and anything an earlier save could not.
  //    The entry itself is sent too, so a browser that could not store it (storage full or blocked) still saves it.
  if (ownerId) withAccount((client) => syncBrowserHistory(client, store, ownerId, [entry])).catch(() => {});

  // 3. Let the app offer "Edit in Workbench" (see src/lib/workbench.js). The raw
  //    studio name is kept because normalizeStudioType() folds unknown studios.
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('generation:saved', { detail: { entry, studio: String(studio) } }));
    } catch { /* never block a save on UI */ }
  }

  return entry;
}

/**
 * Register a finished AI output from any studio. Wraps saveGeneration() with the
 * checks studios otherwise each repeat:
 * - skips empty and `blob:` URLs (page-local, gone after reload);
 * - uploads `data:` URLs (e.g. base64 images) to storage first and registers the
 *   durable public URL, or skips them if the upload fails — never writes megabytes
 *   of base64 into localStorage.
 * saveGeneration() then emits `generation:saved`, which offers "Edit in Workbench".
 *
 * @param {string} studio  raw studio id (e.g. 'cinema', 'upscale', 'audio')
 * @param {'image'|'video'|'audio'} type
 * @param {string} url
 * @param {object} [meta]  { prompt, model, parameters, ... }
 * @returns {Promise<object|null>} the saved entry, or null when skipped
 */
export async function registerGeneration(studio, type, url, meta = {}) {
  if (typeof url !== 'string' || !url || url.startsWith('blob:')) return null;
  let durableUrl = url;
  if (url.startsWith('data:')) {
    try {
      const { uploadFileToSupabase } = await import('./uploadService.js');
      const blob = await (await fetch(url)).blob();
      const ext = (blob.type.split('/')[1] || 'bin').split('+')[0];
      const file = new File([blob], `${studio}-${Date.now()}.${ext}`, { type: blob.type || 'application/octet-stream' });
      durableUrl = (await uploadFileToSupabase(file, { category: type })).url;
    } catch {
      return null;
    }
    if (!durableUrl) return null;
  }
  return saveGeneration({ ...meta, studio, type, url: durableUrl });
}

/**
 * Delete a generation from localStorage (Supabase deletion is deferred
 * to a future cleanup pass; the Edge Function doesn't currently expose DELETE).
 *
 * @param {string} url  The output_url to delete
 * @param {string} [type]  'image' or 'video' (determines localStorage key)
 */
export function deleteGeneration(url, type) {
  const storageKey = getStorageKey(type);
  try {
    const history = JSON.parse(localStorage.getItem(storageKey) || '[]');
    const filtered = history.filter((item) => item.url !== url);
    localStorage.setItem(storageKey, JSON.stringify(filtered));
  } catch (e) {
    // ignore
  }
  // Fire-and-forget: also drop the account copy so it doesn't reappear in Library. The deletion is remembered until a
  // later account list no longer has it (accountHistory.js), so a failed delete or an upload still in flight can't
  // bring the entry back.
  const ownerId = accountId();
  if (ownerId) {
    const store = localStore();
    markDeleted(store, ownerId, url);
    withAccount((client) => deleteFromAccount(client, ownerId, url)).catch(() => {});
  }
}

/**
 * Asks the user to confirm, then deletes a generation everywhere it is stored.
 * Returns true when the caller should drop the entry from its own list.
 */
export function confirmDeleteGeneration(url, type, confirmFn = (msg) => window.confirm(msg)) {
  if (!confirmFn('Delete this generation? This cannot be undone.')) return false;
  deleteGeneration(url, type);
  return true;
}

/**
 * Load all generation history from Supabase + localStorage, merged and
 * deduplicated. Cloud results take priority (they have richer metadata);
 * localStorage entries that don't exist in the cloud are appended as fallback.
 *
 * @returns {Promise<Array>}  Merged entries sorted by timestamp desc
 */
export async function loadGenerationHistory() {
  // 0. Signed in: tie this browser's copy to the account (another account's copy is cleared) and upload whatever
  //    is not in the account yet, so the local list read below is this account's.
  const ownerId = accountId();
  const store = localStore();
  if (ownerId && store) {
    try { await withAccount((client) => syncBrowserHistory(client, store, ownerId)); } catch { /* retried next time */ }
    try { await withAccount((client) => retryDeletes(client, store, ownerId)); } catch { /* retried next time */ }
  }

  // 1. Load from localStorage (immediate, offline-capable). Signed out, a list that belongs to an account is not shown.
  let localResults = [];
  let ownedByAccount = false;
  try { ownedByAccount = !ownerId && !!store?.getItem(HISTORY_OWNER_KEY); } catch { /* storage unavailable */ }
  if (!ownedByAccount) try {
    const imageHistory = JSON.parse(localStorage.getItem('muapi_history') || '[]');
    const videoHistory = JSON.parse(localStorage.getItem('video_history') || '[]');
    localResults = [
      ...imageHistory.map((h) => ({ ...h, type: h.type || 'image', source: 'local' })),
      // video_history also holds audio entries — keep their real type.
      ...videoHistory.map((h) => ({ ...h, type: h.type === 'audio' ? 'audio' : 'video', source: 'local' })),
    ];
  } catch (e) {
    // Ignore parse errors
  }

  // 2. Load the signed-in account's history
  let cloudResults = [];
  let cloudOk = false;
  if (ownerId) {
    try {
      // Deletions the account has not confirmed yet stay hidden.
      const deleted = readDeleted(store, ownerId);
      const listed = await withAccount((client) => listAccount(client, ownerId));
      if (store) confirmDeletes(store, ownerId, new Set(listed.map((i) => i.url)));
      cloudResults = listed.filter((i) => !deleted.has(i.url));
      cloudOk = true;
      // The studios' history sidebars read only the browser lists: put back the account's entries they lack.
      if (store) backfillBrowserHistory(store, ownerId, cloudResults);
    } catch (e) {
      // Silently fall back to localStorage only
    }
  }

  // 3. Merge: deduplicate by URL, prefer cloud entries
  const seenUrls = new Set();
  const merged = [];

  // Cloud first (richer data, authoritative)
  for (const item of cloudResults) {
    if (!item.url || seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);
    merged.push(item);
  }

  // Local fallback (entries not yet persisted to cloud). With the account's list loaded, an entry this browser
  // already uploaded that is no longer in the account was deleted on another device: leave it out.
  const accountLoaded = ownerId && cloudOk;
  const cloudUrls = new Set(cloudResults.map((i) => i.url));
  for (const item of localResults) {
    if (accountLoaded && item.synced && !cloudUrls.has(item.url)) continue;
    if (!item.url || seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);
    merged.push(item);
  }

  // 4. Sort by timestamp desc
  merged.sort((a, b) => {
    const ta = new Date(a.timestamp || a.created_at || 0);
    const tb = new Date(b.timestamp || b.created_at || 0);
    return tb.getTime() - ta.getTime();
  });

  return merged;
}

/**
 * A studio's history sidebar list, read from the browser only when it belongs to whoever is using it: signed in,
 * another account's list is cleared first (ensureBrowserOwner); signed out, a list that belongs to an account is not
 * shown. Studios use this instead of reading localStorage directly.
 * @param {'muapi_history'|'video_history'} key
 */
export function readStudioHistory(key) {
  const store = localStore();
  if (!store) return [];
  const ownerId = accountId();
  try {
    if (ownerId) ensureBrowserOwner(store, ownerId);
    else if (store.getItem(HISTORY_OWNER_KEY)) return [];
    const list = JSON.parse(store.getItem(key) || '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

/**
 * For a studio's history sidebar, which shows its browser list right away: when someone is signed in, load the
 * account's history (which brings the browser lists up to date: results from other devices added, ones deleted
 * elsewhere removed) and return the list as it is now. Returns null when signed out or on failure (keep what's shown).
 * @param {'muapi_history'|'video_history'} key
 * @returns {Promise<Array|null>}
 */
export async function refillStudioHistory(key) {
  if (!accountId()) return null;
  try {
    await loadGenerationHistory();
    return readStudioHistory(key);
  } catch { return null; }
}
