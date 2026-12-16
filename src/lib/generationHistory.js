/**
 * Generation History — Unified save/load for AI-generated content.
 *
 * Saves completed generations to localStorage (immediate; the studios' sidebars read it directly) and, when signed
 * in, to the account's history in Supabase (public.smartvideo_generations via accountHistory.js). Signed in, the
 * account is the source of truth for loadGenerationHistory() (the picker, the Library), so "videos you already made"
 * follow the account to any browser and are never shown to the next person on a shared one. A failed upload waits in
 * a small retry queue and is sent on the next load.
 */

import { isSupabaseConfigured, getClerkUserId, supabase, primeSupabaseIdentity } from './supabase.js';
import { saveToAccount, listAccount, deleteFromAccount, ensureBrowserOwner, releaseBrowser, queueUnsent, readUnsent, dropUnsent, queueThumbSwap, dropThumbSwap, readThumbSwaps,
  sendPending, readBrowserHistory, toRow, HISTORY_OWNER_KEY, httpsUrl, replaceThumbnailInAccount, setThumbnailInBrowser } from './accountHistory.js';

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

/**
 * The studio label stored with a result. A mapped studio uses its mapped value; any other studio keeps its own id
 * (lower case, letters, digits, '-' and '_', at most 40 characters, the table's limit), so Lip Sync, Audio, Zack D and the
 * rest are not all filed as "image". Only a missing or unusable name becomes 'image'.
 * @param {string} studio
 */
function normalizeStudioType(studio) {
  if (STUDIO_TYPE_MAP[studio]) return STUDIO_TYPE_MAP[studio];
  const id = String(studio ?? '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,39}$/.test(id) ? id : 'image';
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

  // 1. localStorage — synchronous, immediate. Signed in, a browser copy that belongs to another account is cleared
  //    first; signed out, one that belongs to an account is cleared (it is in that account's history), so this entry
  //    never lands in someone else's list.
  const ownerId = accountId();
  const store = localStore();
  if (store) { if (ownerId) ensureBrowserOwner(store, ownerId); else releaseBrowser(store); }
  const storageKey = getStorageKey(type);
  try {
    const history = JSON.parse(localStorage.getItem(storageKey) || '[]');
    // Several layers can report the same finished output (a studio and the engine
    // under it); keep one Library entry per URL and skip the cloud save and event.
    const existing = history.find((h) => h && h.url === url);
    if (existing) return existing;
    history.unshift(entry);
    localStorage.setItem(storageKey, JSON.stringify(history.slice(0, MAX_HISTORY)));
  } catch (e) {
    // Ignore storage errors (private mode, quota exceeded, etc.)
  }

  // 2. The signed-in account's history — fire-and-forget. The entry goes in the retry queue before the upload starts
  //    (the page may be closed before it finishes) and leaves it only once the upload succeeded.
  if (ownerId) {
    queueUnsent(store, ownerId, [entry]);
    withAccount((client) => saveToAccount(client, entry, ownerId))
      .then((ok) => { if (ok) dropUnsent(store, ownerId, entry.url); })
      .catch(() => {});
  }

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
 * Register a finished video that only exists as a local Blob (a canvas or caption
 * render): upload it to storage first, then save the durable URL to the Library.
 * Resolves to the saved entry, or null when there is nothing to save or the upload
 * fails — a render must never fail because the Library copy could not be made.
 *
 * @param {string} studio
 * @param {'image'|'video'|'audio'} type
 * @param {Blob} blob
 * @param {object} [meta]  { prompt, model, parameters, ... }
 * @returns {Promise<object|null>}
 */
export async function registerGenerationBlob(studio, type, blob, meta = {}) {
  if (typeof Blob === 'undefined' || !(blob instanceof Blob) || !blob.size) return null;
  try {
    const { uploadFileToSupabase } = await import('./uploadService.js');
    const ext = (blob.type.split('/')[1] || 'webm').split(';')[0].split('+')[0];
    const file = new File([blob], `${studio}-${Date.now()}.${ext}`, { type: blob.type || 'video/webm' });
    const durableUrl = (await uploadFileToSupabase(file, { category: type })).url;
    return durableUrl ? saveGeneration({ ...meta, studio, type, url: durableUrl }) : null;
  } catch {
    return null;
  }
}

/**
 * Delete a generation from the browser copy and, when signed in, from the account's history.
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
  // Fire-and-forget: also drop the account copy (and a queued upload of it) so it doesn't reappear in Library.
  const ownerId = accountId();
  if (ownerId) {
    dropUnsent(localStore(), ownerId, url);
    withAccount((client) => deleteFromAccount(client, ownerId, url)).catch(() => {});
  }
}

/**
 * Puts a thumbnail on a result that already exists: in this browser's copy and, signed in, in the account's history,
 * so the Library, the Video Pages picker and every other browser show it. `thumbnailUrl` must be a hosted https image
 * (a local data: picture cannot be kept for the account); pass null to go back to the result's own picture.
 *
 * @param {string} url            The result's output URL (its identity in the history)
 * @param {string|null} thumbnailUrl
 * @param {object|null} [item]    The result as the Library lists it. A result only the server lists has no stored copy
 *   to change, so it is saved with the thumbnail (browser and, signed in, account) instead of the change being lost.
 * @returns {Promise<{ thumbnail_url: string, account: 'updated'|'saved'|'queued'|'missing'|'unavailable'|'failed' }>}
 *   `account` says where it was kept beyond this browser: 'updated' (in the account), 'saved' (a result with no stored
 *   copy was saved with it), 'queued' (the account swap was interrupted; the result waits in the retry queue and goes
 *   back up with the thumbnail), 'missing' (the account has no row yet, so it goes up with the result), 'unavailable'
 *   (signed out), 'failed' (the account could not be reached; the browser copy is changed).
 */
export async function setGenerationThumbnail(url, thumbnailUrl, item = null) {
  if (!url) throw new Error('Choose a saved result first.');
  const hosted = thumbnailUrl == null ? null : httpsUrl(thumbnailUrl);
  if (thumbnailUrl != null && !hosted) throw new Error('Only a hosted (https) image can be saved as a thumbnail.');
  const ownerId = accountId();
  const store = localStore();
  const changed = store ? setThumbnailInBrowser(store, ownerId, url, hosted) : 0;
  const shown = hosted || url;
  // A result that only the server lists has no stored copy here yet: save it with its thumbnail, so the thumbnail
  // survives a reload instead of living only in the open page.
  const keepCopy = () => {
    if (!hosted || changed > 0 || !item || item.url !== url) return false;
    const type = item.type === 'video' || item.type === 'audio' ? item.type : 'image';
    return !!saveGeneration({ ...item, type, studio: item.studio || (type === 'video' ? 'video' : 'image'), thumbnail_url: hosted });
  };
  if (!ownerId) { keepCopy(); return { thumbnail_url: shown, account: 'unavailable' }; }
  try {
    const outcome = await withAccount((client) => replaceThumbnailInAccount(client, ownerId, url, hosted, store));
    dropThumbSwap(store, ownerId, url);
    if (outcome === 'missing' && keepCopy()) return { thumbnail_url: shown, account: 'saved' };
    return { thumbnail_url: shown, account: outcome };
  } catch {
    keepCopy();
    // The account did not take it. Remember the change, so the next load tries again instead of showing the
    // account's unchanged row and losing it.
    queueThumbSwap(store, ownerId, url, hosted);
    return { thumbnail_url: shown, account: 'failed' };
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

const newestFirst = (list) => {
  const seen = new Set();
  return list.filter((i) => i?.url && !seen.has(i.url) && seen.add(i.url))
    .sort((a, b) => new Date(b.timestamp || b.created_at || 0) - new Date(a.timestamp || a.created_at || 0));
};

/**
 * All of this person's generation history, newest first.
 * - Signed in: the account's history (plus results still waiting to upload). If the account can't be reached, this
 *   browser's copy (which belongs to the account) is used instead.
 * - Signed out: this browser's copy, unless it belongs to an account.
 *
 * @returns {Promise<Array>}
 */
export async function loadGenerationHistory() {
  const ownerId = accountId();
  const store = localStore();
  const browserCopy = () => (store ? readBrowserHistory(store).map((h) => ({ ...h, source: 'local' })) : []);

  if (!ownerId) {
    let owned = false;
    try { owned = !!store?.getItem(HISTORY_OWNER_KEY); } catch { /* storage unavailable */ }
    return owned ? [] : newestFirst(browserCopy());
  }

  if (store) ensureBrowserOwner(store, ownerId);
  let allSent = true;
  try { allSent = await withAccount((client) => sendPending(client, store, ownerId)); } catch { allSent = false; }
  try {
    const listed = await withAccount((client) => listAccount(client, ownerId));
    // The account changed while this load waited: its result is not the current person's.
    if (accountId() !== ownerId) return [];
    const waiting = readUnsent(store, ownerId).map((h) => ({ ...h, source: 'local' }));
    // Results the account can't store (blob:/data: links) stay in this browser only: show them too. If the
    // first-sign-in upload of this browser's copy hasn't gone through yet, show that whole copy.
    const browser = browserCopy();
    const extra = allSent ? browser.filter((h) => !toRow(h)) : browser;
    // A thumbnail change the account has not taken yet still shows (and is retried by sendPending above).
    const swaps = new Map(readThumbSwaps(store, ownerId).map((w) => [w.url, w.thumbnail_url]));
    const shown = swaps.size ? listed.map((h) => (swaps.has(h.url) ? { ...h, thumbnail_url: swaps.get(h.url) || h.url } : h)) : listed;
    return newestFirst([...shown, ...waiting, ...extra]);
  } catch {
    // Offline: this browser's copy plus results still waiting to upload (they may be all that's left after a switch).
    return accountId() === ownerId
      ? newestFirst([...browserCopy(), ...readUnsent(store, ownerId).map((h) => ({ ...h, source: 'local' }))]) : [];
  }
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
 * For a studio's history sidebar when its browser list is empty and someone is signed in (e.g. another browser, or
 * another account used this one): the account's results of that kind. Returns null when signed out or on failure.
 * @param {'muapi_history'|'video_history'} key
 * @returns {Promise<Array|null>}
 */
export async function refillStudioHistory(key) {
  if (!accountId()) return null;
  try {
    const all = await loadGenerationHistory();
    const isVideoList = key === 'video_history';
    return all.filter((i) => (isVideoList ? i.type === 'video' || i.type === 'audio' : i.type !== 'video' && i.type !== 'audio'));
  } catch { return null; }
}
