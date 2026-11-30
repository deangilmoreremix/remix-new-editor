/**
 * "Videos you already made", kept per signed-in account (public.smartvideo_generations, owner-only RLS on the
 * verified Clerk `sub`; supabase/migrations/20261201120000_smartvideo_generations.sql).
 *
 * generationHistory.js still keeps a browser copy in localStorage (muapi_history / video_history), which the studios
 * read directly. This module ties that copy to one account:
 *   - HISTORY_OWNER_KEY records which account the browser copy belongs to. A browser copy with no owner becomes the
 *     account's as soon as it is signed in (on any save or load), and is uploaded to it.
 *   - Entries are uploaded until they succeed (an entry is marked `synced` only after its upload), so a result saved
 *     offline or during an outage still reaches the account later.
 *   - When a different account signs in, the previous account's browser copy is cleared, so the next person on a
 *     shared browser never sees it; its entries not uploaded yet are kept aside for it until it signs in again.
 *
 * Every function takes its client/storage so it can be tested without a browser or a database.
 */

export const TABLE = 'smartvideo_generations';
export const HISTORY_OWNER_KEY = 'sv_history_owner';
export const LOCAL_HISTORY_KEYS = ['muapi_history', 'video_history'];

const TYPES = new Set(['image', 'video', 'audio']);
const cut = (v, n) => String(v ?? '').slice(0, n);
const httpsUrl = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) && u.length <= 2048 ? u : null);

/** Local history entry -> table row (no owner: the database fills it from the caller's token). null when unusable. */
export function toRow(entry) {
  const url = httpsUrl(entry?.url);
  if (!url) return null;
  let parameters = entry.parameters && typeof entry.parameters === 'object' ? entry.parameters : {};
  if (entry.request_id) parameters = { ...parameters, muapi_request_id: entry.request_id };
  // The entry's own id is what the studios use (Video Studio sends it as request_id for Extend / 4K): keep it.
  if (entry.id != null && String(entry.id) !== String(entry.request_id ?? '')) parameters = { ...parameters, local_id: String(entry.id) };
  // The table allows < 64 KB (pg_column_size, bytes); measure bytes, not UTF-16 units, with a margin.
  try { if (new TextEncoder().encode(JSON.stringify(parameters)).length > 48000) parameters = {}; } catch { parameters = {}; }
  return {
    studio: cut(entry.studio || 'image', 40),
    type: TYPES.has(entry.type) ? entry.type : 'image',
    url,
    thumbnail_url: httpsUrl(entry.thumbnail_url),
    prompt: cut(entry.prompt, 4000),
    model: cut(entry.model, 200),
    parameters,
    ...(entry.timestamp && !Number.isNaN(Date.parse(entry.timestamp)) ? { created_at: new Date(entry.timestamp).toISOString() } : {}),
  };
}

/** Table row -> the entry shape loadGenerationHistory() returns. */
export function fromRow(row) {
  const p = row.parameters || {};
  const requestId = p.muapi_request_id || null;
  return {
    // The studios' own id (the provider request id for Video Studio), not the table row's id.
    id: p.local_id || requestId || row.id,
    ...(requestId ? { request_id: requestId } : {}),
    account_row_id: row.id,
    url: row.url,
    prompt: row.prompt || '',
    model: row.model || '',
    studio: row.studio,
    type: TYPES.has(row.type) ? row.type : 'image',
    timestamp: row.created_at,
    parameters: row.parameters || {},
    thumbnail_url: row.thumbnail_url || row.url,
    source: 'cloud',
  };
}

/**
 * Saves entries to the signed-in account. Already-saved URLs are left as they are. Returns true on success.
 * The owner is set explicitly as well; RLS still refuses any owner but the caller's verified `sub`.
 */
export async function saveToAccount(client, entries, ownerId) {
  const rows = (Array.isArray(entries) ? entries : [entries]).map(toRow).filter(Boolean)
    .map((r) => (ownerId ? { ...r, clerk_user_id: ownerId } : r));
  if (!rows.length) return true;
  // Unique (clerk_user_id, url): a URL the account already has is skipped, not duplicated.
  const seen = new Set();
  const unique = rows.filter((r) => (seen.has(r.url) ? false : seen.add(r.url)));
  const { error } = await client.from(TABLE).upsert(unique, { onConflict: 'clerk_user_id,url', ignoreDuplicates: true });
  return !error;
}

/** The signed-in account's history, newest first (RLS returns only the caller's rows; the filter is a second guard). */
export async function listAccount(client, ownerId, limit = 500) {
  if (!ownerId) return [];
  const { data, error } = await client.from(TABLE).select('*').eq('clerk_user_id', ownerId)
    .order('created_at', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data || []).map(fromRow);
}

export async function deleteFromAccount(client, ownerId, url) {
  if (!ownerId || !url) return false;
  const { error } = await client.from(TABLE).delete().eq('clerk_user_id', ownerId).eq('url', url);
  return !error;
}

export const HISTORY_PENDING_PREFIX = 'sv_history_pending:';
const PENDING_PREFIX = HISTORY_PENDING_PREFIX;
const readList = (storage, key) => { try { const v = JSON.parse(storage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const writeList = (storage, key, list) => { try { if (list.length) storage.setItem(key, JSON.stringify(list)); else storage.removeItem(key); return true; } catch { return false; } };
const unsynced = (list) => list.filter((e) => e && !e.synced && toRow(e));
// Some studios rewrite their list without `type` (VideoStudio's video_history). The list an entry is in says what it is:
// video_history holds videos (and audio, which keeps its type), muapi_history holds images. Same rule as the loader.
const typed = (key, e) => (key === 'video_history' ? { ...e, type: e.type === 'audio' ? 'audio' : 'video' } : { ...e, type: e.type || 'image' });
const readTyped = (storage, key) => readList(storage, key).filter(Boolean).map((e) => typed(key, e));

/**
 * Adds `entries` to `owner`'s set-aside list. If the full list doesn't fit, the older set-aside entries are dropped
 * before these. Returns whether it was saved.
 */
function setAside(storage, owner, entries) {
  const key = PENDING_PREFIX + owner;
  const merged = [...readList(storage, key), ...entries];
  for (const n of [200, entries.length, Math.ceil(entries.length / 2), 1]) {
    if (writeList(storage, key, merged.slice(-Math.min(n, merged.length)))) return true;
  }
  return false;
}

/**
 * Synchronous part of the ownership rule, safe to call before any local write. Returns 'mine' | 'claimed' | 'switched'.
 *   - no owner yet: the browser's list becomes `ownerId`'s now (it is uploaded by syncBrowserHistory);
 *   - another owner: that account's entries not yet uploaded are set aside for it (sv_history_pending:<id>, uploaded
 *     when it signs in again), its list is cleared, and the browser is handed to `ownerId`.
 */
export function ensureBrowserOwner(storage, ownerId) {
  if (!ownerId) return 'claimed';
  let owner = null;
  try { owner = storage.getItem(HISTORY_OWNER_KEY); } catch { return 'mine'; }
  if (owner === ownerId) return 'mine';
  if (owner) {
    // The lists are removed before the set-aside copy is written: that copy is a subset of them, so removing them
    // first frees the space it needs even when storage is nearly full.
    const keep = LOCAL_HISTORY_KEYS.flatMap((k) => unsynced(readTyped(storage, k)));
    LOCAL_HISTORY_KEYS.forEach((k) => { try { storage.removeItem(k); } catch { /* ignore */ } });
    if (keep.length) setAside(storage, owner, keep);
  }
  try { storage.setItem(HISTORY_OWNER_KEY, ownerId); } catch { /* storage unavailable */ }
  return owner ? 'switched' : 'claimed';
}

/**
 * Uploads everything of `ownerId`'s that is not in the account yet: `extra` (a result just made, sent even when the
 * browser could not store it), browser entries without `synced`, and anything set aside for this account while another
 * one used the browser. Entries are marked `synced` only after the upload
 * succeeds, so a failed or offline save is retried on the next save or load. Returns the number uploaded, or -1.
 */
export async function syncBrowserHistory(client, storage, ownerId, extra = []) {
  if (!ownerId) return 0;
  // No usable browser storage (blocked or full): still send what was just made.
  if (!storage) return (await saveToAccount(client, extra, ownerId).catch(() => false)) ? extra.length : -1;
  ensureBrowserOwner(storage, ownerId);
  const pendingKey = PENDING_PREFIX + ownerId;
  // Never (re)upload something deleted here whose deletion the account has not confirmed yet.
  const deleted = readDeleted(storage, ownerId);
  const todo = [...extra, ...LOCAL_HISTORY_KEYS.flatMap((k) => unsynced(readTyped(storage, k))), ...unsynced(readList(storage, pendingKey))]
    .filter((e) => !deleted.has(e?.url));
  if (!todo.length) return 0;
  const ok = await saveToAccount(client, todo, ownerId).catch(() => false);
  if (!ok) return -1;
  // Re-read: the list may have changed during the upload. Only the uploaded URLs are marked.
  const done = new Set(todo.map((e) => e.url));
  if (storage.getItem(HISTORY_OWNER_KEY) === ownerId) {
    LOCAL_HISTORY_KEYS.forEach((k) => {
      const list = readList(storage, k);
      if (list.some((e) => e && done.has(e.url) && !e.synced)) writeList(storage, k, list.map((e) => (e && done.has(e.url) ? { ...e, synced: true } : e)));
    });
  }
  writeList(storage, pendingKey, readList(storage, pendingKey).filter((e) => !done.has(e?.url)));
  return todo.length;
}

/**
 * Before browser storage is wiped (the Clerk session reset in AuthLayout.jsx): the owning account's results not
 * uploaded yet are moved to its set-aside list, which the reset keeps, so its next sign-in still uploads them.
 */
export function setAsideUnsynced(storage) {
  let owner = null;
  try { owner = storage.getItem(HISTORY_OWNER_KEY); } catch { return 0; }
  if (!owner) return 0;
  const keep = LOCAL_HISTORY_KEYS.flatMap((k) => unsynced(readTyped(storage, k)));
  if (!keep.length) return 0;
  // The account's lists are wiped by the reset anyway; removing them first frees the space the copy needs.
  LOCAL_HISTORY_KEYS.forEach((k) => { try { storage.removeItem(k); } catch { /* ignore */ } });
  return setAside(storage, owner, keep) ? keep.length : 0;
}

/**
 * Makes this browser's lists match the account's history (the studios' history sidebars read only those): puts back
 * entries the lists lack (e.g. after another account used the browser), marked `synced`, newest first, at most `max`
 * per list; and drops entries that were uploaded but are no longer in the account (deleted on another device).
 * `accountEntries` must be the account's full list as just loaded. Returns the number added.
 */
export function backfillBrowserHistory(storage, ownerId, accountEntries, max = 100) {
  if (!ownerId || !storage || !Array.isArray(accountEntries) || !accountEntries.length) return 0;
  try { if (storage.getItem(HISTORY_OWNER_KEY) !== ownerId) return 0; } catch { return 0; }
  let added = 0;
  const inAccount = new Set(accountEntries.map((e) => e?.url));
  for (const key of LOCAL_HISTORY_KEYS) {
    // Entries already uploaded but no longer in the account were deleted elsewhere: drop them here too.
    // Entries not uploaded yet are kept (they still have to reach the account).
    const all = readList(storage, key);
    const list = all.filter((e) => !(e?.synced && !inAccount.has(e.url)));
    if (list.length !== all.length) writeList(storage, key, list);
    const have = new Set(list.map((e) => e?.url));
    const wanted = accountEntries.filter((e) => e?.url && !have.has(e.url)
      && (key === 'video_history' ? e.type === 'video' || e.type === 'audio' : e.type !== 'video' && e.type !== 'audio'));
    if (!wanted.length) continue;
    const merged = [...list, ...wanted.map(({ source, ...e }) => ({ ...e, synced: true }))]
      .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0)).slice(0, max);
    if (writeList(storage, key, merged)) added += merged.filter((e) => !have.has(e.url)).length;
  }
  return added;
}

// Deletions the account has not confirmed yet, per account: kept until a later account list no longer has the URL
// (so a failed delete, or an upload still in flight that recreates the row, cannot bring it back), sent again on
// every load, never re-uploaded, and hidden from the lists meanwhile.
export const HISTORY_DELETED_PREFIX = 'sv_history_deleted:';

export function readDeleted(storage, ownerId) {
  if (!storage || !ownerId) return new Set();
  return new Set(readList(storage, HISTORY_DELETED_PREFIX + ownerId).filter((u) => typeof u === 'string'));
}

export function markDeleted(storage, ownerId, url) {
  if (!storage || !ownerId || !url) return;
  const set = readDeleted(storage, ownerId);
  set.add(url);
  writeList(storage, HISTORY_DELETED_PREFIX + ownerId, [...set].slice(-500));
}

export function unmarkDeleted(storage, ownerId, url) {
  if (!storage || !ownerId) return;
  const set = readDeleted(storage, ownerId);
  if (set.delete(url)) writeList(storage, HISTORY_DELETED_PREFIX + ownerId, [...set]);
}

/**
 * Sends the pending deletions again. They are not forgotten here: an upload still in flight could recreate a row
 * after its delete, so a deletion is only forgotten by confirmDeletes(), once a later account list no longer has it.
 */
export async function retryDeletes(client, storage, ownerId) {
  for (const url of readDeleted(storage, ownerId)) await deleteFromAccount(client, ownerId, url).catch(() => false);
}

/** Forgets the pending deletions that the account's list (just loaded, after retryDeletes) no longer has. */
export function confirmDeletes(storage, ownerId, accountUrls) {
  const left = [...readDeleted(storage, ownerId)].filter((u) => accountUrls.has(u));
  writeList(storage, HISTORY_DELETED_PREFIX + ownerId, left);
}
